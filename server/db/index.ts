import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { AppError } from '../middleware/error-handler.ts';
import { buildPoolConfig, loadDatabaseParams } from './config.ts';
import { wrapDatabaseError } from './errors.ts';
import * as schema from './schema/index.ts';

export type NeerguardDatabase = NodePgDatabase<typeof schema>;

let poolInstance: pg.Pool | null = null;
let dbInstance: NeerguardDatabase | null = null;

/**
 * Lazy pool initialisation: never opens sockets on module import or server startup.
 * This ensures health checks and non-DB endpoints start reliably even before PostgreSQL
 * is reachable in local development.
 */
export function getPool(): pg.Pool {
  if (!poolInstance) {
    const params = loadDatabaseParams();
    poolInstance = new pg.Pool(buildPoolConfig(params));
    poolInstance.on('error', (error) => {
      console.error('Unexpected idle PostgreSQL client error:', error.message);
    });
  }
  return poolInstance;
}

export function getDb(): NeerguardDatabase {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

/**
 * Executes a multi-step unit of work inside a single PostgreSQL transaction.
 * Automatically commits on success, rolls back on error, and sanitizes DB errors.
 */
export async function withTransaction<T>(
  work: (tx: Parameters<Parameters<NeerguardDatabase['transaction']>[0]>[0]) => Promise<T>,
  contextLabel = 'database transaction',
): Promise<T> {
  try {
    return await getDb().transaction(work);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw wrapDatabaseError(error, contextLabel);
  }
}

export interface DatabaseHealthStatus {
  reachable: boolean;
  complaintsSchemaReady: boolean;
  latencyMs: number | null;
}

/**
 * Safe database readiness probe exposing zero connection strings, hostnames, or credentials.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  const startedAt = Date.now();
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    const schemaCheck = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'citizen_complaints'
       ) AS exists`,
    );
    return {
      reachable: true,
      complaintsSchemaReady: Boolean(schemaCheck.rows[0]?.exists),
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      reachable: false,
      complaintsSchemaReady: false,
      latencyMs: null,
    };
  }
}

export async function closeDatabase(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
  }
}

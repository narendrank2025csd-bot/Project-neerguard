import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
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
    throw wrapDatabaseError(error, contextLabel);
  }
}

export async function closeDatabase(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    dbInstance = null;
  }
}

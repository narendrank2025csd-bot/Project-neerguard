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

export type DatabaseDiagnosticCode =
  | 'OK'
  | 'NOT_CONFIGURED'
  | 'SCHEMA_MISSING'
  | 'CONNECTION_REFUSED'
  | 'AUTH_FAILED'
  | 'TIMEOUT'
  | 'SSL_ERROR'
  | 'UNREACHABLE';

export interface DatabaseHealthStatus {
  reachable: boolean;
  coreSchemaReady: boolean;
  complaintsSchemaReady: boolean;
  infrastructureSchemaReady: boolean;
  dataImportsSchemaReady: boolean;
  directorySchemaReady: boolean;
  appliedMigrationsCount: number | null;
  diagnosticCode: DatabaseDiagnosticCode;
  latencyMs: number | null;
}

function classifyDbError(error: unknown): DatabaseDiagnosticCode {
  if (!error || typeof error !== 'object') return 'UNREACHABLE';
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  const msg = 'message' in error ? String((error as { message?: unknown }).message ?? '').toLowerCase() : '';
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EHOSTUNREACH') {
    return 'CONNECTION_REFUSED';
  }
  if (code === '28P01' || code === '28000') {
    return 'AUTH_FAILED';
  }
  if (code === 'ETIMEDOUT' || msg.includes('timeout')) {
    return 'TIMEOUT';
  }
  if (msg.includes('ssl') || msg.includes('certificate')) {
    return 'SSL_ERROR';
  }
  return 'UNREACHABLE';
}

/**
 * Safe database readiness probe exposing zero connection strings, hostnames, or credentials.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  const startedAt = Date.now();
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    const schemaCheck = await pool.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN (
             'districts',
             'utilities',
             'users',
             'audit_logs',
             'schema_migrations',
             'citizen_complaints',
             'infrastructure_registry_assets',
             'data_import_batches',
             'tn_local_bodies'
           )`,
    );
    const present = new Set(schemaCheck.rows.map((r) => r.table_name));
    const coreSchemaReady =
      present.has('districts') &&
      present.has('utilities') &&
      present.has('users') &&
      present.has('audit_logs');
    const complaintsSchemaReady = present.has('citizen_complaints');
    const infrastructureSchemaReady = present.has('infrastructure_registry_assets');
    const dataImportsSchemaReady = present.has('data_import_batches');
    const directorySchemaReady = present.has('tn_local_bodies');
    const allReady =
      coreSchemaReady &&
      complaintsSchemaReady &&
      infrastructureSchemaReady &&
      dataImportsSchemaReady &&
      directorySchemaReady;

    let appliedMigrationsCount: number | null = null;
    if (present.has('schema_migrations')) {
      try {
        const countRes = await pool.query<{ cnt: string }>(
          'SELECT COUNT(*)::text AS cnt FROM schema_migrations',
        );
        appliedMigrationsCount = Number(countRes.rows[0]?.cnt ?? 0);
      } catch {
        appliedMigrationsCount = null;
      }
    }

    return {
      reachable: true,
      coreSchemaReady,
      complaintsSchemaReady,
      infrastructureSchemaReady,
      dataImportsSchemaReady,
      directorySchemaReady,
      appliedMigrationsCount,
      diagnosticCode: allReady ? 'OK' : 'SCHEMA_MISSING',
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      reachable: false,
      coreSchemaReady: false,
      complaintsSchemaReady: false,
      infrastructureSchemaReady: false,
      dataImportsSchemaReady: false,
      directorySchemaReady: false,
      appliedMigrationsCount: null,
      diagnosticCode: classifyDbError(error),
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

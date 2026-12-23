import type { PoolConfig } from 'pg';
import { z } from 'zod';

/**
 * Discrete PostgreSQL connection parameters avoid fragile connection-string
 * parsing and prevent accidentally logging embedded credentials in URLs.
 */
const dbEnvSchema = z.object({
  SQL_HOST: z.string().min(1, 'SQL_HOST is required'),
  SQL_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  SQL_DB_NAME: z.string().min(1, 'SQL_DB_NAME is required'),
  SQL_USER: z.string().min(1, 'SQL_USER is required'),
  SQL_PASSWORD: z.string().min(1, 'SQL_PASSWORD is required'),
  SQL_SSL: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
  SQL_POOL_MAX: z.coerce.number().int().min(1).max(50).optional().default(10),
});

export type DatabaseConnectionParams = z.infer<typeof dbEnvSchema>;

export function loadDatabaseParams(source: NodeJS.ProcessEnv = process.env): DatabaseConnectionParams {
  const parsed = dbEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Incomplete PostgreSQL configuration: ${details}`);
  }
  return parsed.data;
}

export function buildPoolConfig(params: DatabaseConnectionParams): PoolConfig {
  return {
    host: params.SQL_HOST,
    port: params.SQL_PORT,
    database: params.SQL_DB_NAME,
    user: params.SQL_USER,
    password: params.SQL_PASSWORD,
    ssl: params.SQL_SSL ? { rejectUnauthorized: true } : false,
    max: params.SQL_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
}

/**
 * Returns the first non-empty (after trimming) string among primary, fallback,
 * and defaultValue. Prevents empty `.env` placeholders (e.g. `SQL_ADMIN_USER=`)
 * from suppressing fallback values via nullish coalescing (`??`).
 */
export function resolveNonEmptyEnv(
  primary: string | undefined,
  fallback?: string | undefined,
  defaultValue = '',
): string {
  if (typeof primary === 'string' && primary.trim().length > 0) {
    return primary.trim();
  }
  if (typeof fallback === 'string' && fallback.trim().length > 0) {
    return fallback.trim();
  }
  return defaultValue;
}

/**
 * Builds an env snapshot for DDL/maintenance scripts (`migrate`, `sync-admin-directory`,
 * `enable-postgis`, `reset-dev`), preferring non-empty `SQL_ADMIN_*` credentials and
 * cleanly falling back to `SQL_USER` / `SQL_PASSWORD` when admin vars are blank.
 */
export function buildAdminDatabaseEnv(
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return {
    ...source,
    SQL_USER: resolveNonEmptyEnv(source.SQL_ADMIN_USER, source.SQL_USER) || undefined,
    SQL_PASSWORD: resolveNonEmptyEnv(source.SQL_ADMIN_PASSWORD, source.SQL_PASSWORD) || undefined,
  };
}

export function hasLocalDatabaseEnv(source: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    source.SQL_HOST?.trim() &&
      source.SQL_DB_NAME?.trim() &&
      source.SQL_USER?.trim() &&
      source.SQL_PASSWORD?.trim(),
  );
}

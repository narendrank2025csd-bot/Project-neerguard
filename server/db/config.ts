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

export function hasLocalDatabaseEnv(source: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    source.SQL_HOST &&
      source.SQL_DB_NAME &&
      source.SQL_USER &&
      source.SQL_PASSWORD,
  );
}

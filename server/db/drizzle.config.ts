import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { resolveNonEmptyEnv } from './config.ts';

/**
 * Drizzle Kit configuration for local PostgreSQL schema introspection and
 * migration generation. Uses SQL_ADMIN_* credentials strictly for DDL tasks;
 * runtime traffic uses the least-privilege SQL_USER account.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema/index.ts',
  out: './server/db/migrations',
  dbCredentials: {
    host: resolveNonEmptyEnv(process.env.SQL_HOST, undefined, 'localhost'),
    port: Number(resolveNonEmptyEnv(process.env.SQL_PORT, undefined, '5432')),
    database: resolveNonEmptyEnv(process.env.SQL_DB_NAME, undefined, 'neerguard_dev'),
    user: resolveNonEmptyEnv(process.env.SQL_ADMIN_USER, process.env.SQL_USER, 'postgres'),
    password: resolveNonEmptyEnv(process.env.SQL_ADMIN_PASSWORD, process.env.SQL_PASSWORD, ''),
    ssl: process.env.SQL_SSL === 'true' ? { rejectUnauthorized: true } : false,
  },
  strict: true,
  verbose: true,
});

import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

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
    host: process.env.SQL_HOST ?? 'localhost',
    port: Number(process.env.SQL_PORT ?? 5432),
    database: process.env.SQL_DB_NAME ?? 'neerguard_dev',
    user: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER ?? 'postgres',
    password: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD ?? '',
    ssl: process.env.SQL_SSL === 'true' ? { rejectUnauthorized: true } : false,
  },
  strict: true,
  verbose: true,
});

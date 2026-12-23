import 'dotenv/config';
import pg from 'pg';
import {
  buildAdminDatabaseEnv,
  buildPoolConfig,
  loadDatabaseParams,
  resolveNonEmptyEnv,
} from '../config.ts';

/**
 * Local-only destructive reset helper.
 * Refuses to execute in production or against non-local hosts to protect real data.
 */
async function resetLocalDevelopmentDatabase(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset database when NODE_ENV=production.');
  }

  const host = resolveNonEmptyEnv(process.env.SQL_HOST, undefined, 'localhost').toLowerCase();
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocalHost && process.env.ALLOW_NON_LOCAL_DEV_RESET !== 'true') {
    throw new Error(
      `Refusing to reset non-local database host "${host}". Set ALLOW_NON_LOCAL_DEV_RESET=true only if intentional.`,
    );
  }

  const params = loadDatabaseParams(buildAdminDatabaseEnv(process.env));

  const pool = new pg.Pool(buildPoolConfig(params));
  const client = await pool.connect();

  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE;');
    await client.query('CREATE SCHEMA public;');
    console.log('Local development schema reset. Run npm run db:migrate && npm run db:seed next.');
  } finally {
    client.release();
    await pool.end();
  }
}

resetLocalDevelopmentDatabase().catch((error) => {
  console.error('Database reset aborted:', error instanceof Error ? error.message : error);
  process.exit(1);
});

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { buildPoolConfig, loadDatabaseParams } from '../config.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');

async function runMigrations(): Promise<void> {
  const params = loadDatabaseParams({
    ...process.env,
    SQL_USER: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER,
    SQL_PASSWORD: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD,
  });

  const pool = new pg.Pool(buildPoolConfig(params));
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        checksum_sha256 TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((file) => /^\d{4}_.+\.sql$/.test(file))
      .sort();

    for (const filename of files) {
      const fullPath = path.join(MIGRATIONS_DIR, filename);
      const sqlContent = fs.readFileSync(fullPath, 'utf8');
      const checksum = crypto.createHash('sha256').update(sqlContent).digest('hex');

      const existing = await client.query<{ checksum_sha256: string }>(
        'SELECT checksum_sha256 FROM schema_migrations WHERE filename = $1',
        [filename],
      );

      if (existing.rows.length > 0) {
        if (existing.rows[0].checksum_sha256 !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${filename}. Do not edit already-applied migrations.`,
          );
        }
        console.log(`Skipped (already applied): ${filename}`);
        continue;
      }

      console.log(`Applying migration: ${filename}`);
      await client.query('BEGIN');
      try {
        await client.query(sqlContent);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum_sha256) VALUES ($1, $2)',
          [filename, checksum],
        );
        await client.query('COMMIT');
        console.log(`Applied: ${filename}`);
      } catch (migrationError) {
        await client.query('ROLLBACK');
        throw migrationError;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

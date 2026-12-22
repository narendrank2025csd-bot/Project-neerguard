import 'dotenv/config';
import pg from 'pg';
import { buildPoolConfig, loadDatabaseParams } from '../config.ts';
import {
  EXPECTED_GEO_TABLES,
  EXPECTED_GIST_INDEXES,
  loadPostgisReconcileSql,
  planPostgisReconciliation,
  type PostgisInspectionSnapshot,
} from '../utils/postgis-migration.ts';

export async function inspectPostgisState(client: pg.PoolClient): Promise<PostgisInspectionSnapshot> {
  const [extRes, availRes, colRes, idxRes] = await Promise.all([
    client.query<{ extversion: string }>(
      `SELECT extversion FROM pg_extension WHERE extname = 'postgis' LIMIT 1`,
    ),
    client.query(`SELECT 1 FROM pg_available_extensions WHERE name = 'postgis' LIMIT 1`),
    client.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND column_name = 'geom'
           AND table_name = ANY($1::text[])`,
      [[...EXPECTED_GEO_TABLES]],
    ),
    client.query<{ indexname: string }>(
      `SELECT indexname
         FROM pg_indexes
         WHERE schemaname = 'public'
           AND indexname = ANY($1::text[])`,
      [[...EXPECTED_GIST_INDEXES]],
    ),
  ]);

  const tablesWithGeomColumn = colRes.rows.map((r) => r.table_name);
  let pendingNullGeomCount = 0;

  if (extRes.rows.length > 0 && tablesWithGeomColumn.length === EXPECTED_GEO_TABLES.length) {
    const nullCheck = await client.query<{ total_null: string }>(`
      SELECT (
        (SELECT COUNT(*) FROM districts WHERE geom IS NULL AND boundary_geojson IS NOT NULL) +
        (SELECT COUNT(*) FROM distribution_zones WHERE geom IS NULL AND boundary_geojson IS NOT NULL) +
        (SELECT COUNT(*) FROM pipeline_segments WHERE geom IS NULL AND geometry_geojson IS NOT NULL) +
        (SELECT COUNT(*) FROM infrastructure_assets WHERE geom IS NULL AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180) +
        (SELECT COUNT(*) FROM flow_meters WHERE geom IS NULL AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
      )::text AS total_null
    `);
    pendingNullGeomCount = Number(nullCheck.rows[0]?.total_null ?? 0);
  }

  return {
    extensionInstalled: extRes.rows.length > 0,
    extensionAvailable: availRes.rows.length > 0,
    extensionVersion: extRes.rows[0]?.extversion ?? null,
    tablesWithGeomColumn,
    existingGistIndexes: idxRes.rows.map((r) => r.indexname),
    pendingNullGeomCount,
  };
}

export async function reconcilePostgisIfAvailable(
  client: pg.PoolClient,
  options: { forceBackfill?: boolean; dryRun?: boolean } = {},
): Promise<void> {
  const snapshot = await inspectPostgisState(client);
  const plan = planPostgisReconciliation(snapshot, { forceBackfill: options.forceBackfill });

  console.log(
    JSON.stringify({
      channel: 'postgis_reconciliation',
      action: plan.action,
      extensionInstalled: snapshot.extensionInstalled,
      extensionAvailable: snapshot.extensionAvailable,
      extensionVersion: snapshot.extensionVersion,
      missingGeomTables: plan.missingGeomTables,
      missingGistIndexes: plan.missingGistIndexes,
      pendingNullGeomCount: snapshot.pendingNullGeomCount ?? 0,
      dryRun: Boolean(options.dryRun),
      reason: plan.reason,
    }),
  );

  if (plan.action !== 'APPLY_RECONCILIATION' || options.dryRun) {
    return;
  }

  const sqlContent = loadPostgisReconcileSql();
  await client.query('BEGIN');
  try {
    await client.query(sqlContent);
    await client.query('COMMIT');
    console.log('Late-PostGIS reconciliation completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--check') || args.has('--dry-run');

  const params = loadDatabaseParams({
    ...process.env,
    SQL_USER: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER,
    SQL_PASSWORD: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD,
  });

  const pool = new pg.Pool(buildPoolConfig(params));
  const client = await pool.connect();

  try {
    await reconcilePostgisIfAvailable(client, { forceBackfill: !dryRun, dryRun });
  } finally {
    client.release();
    await pool.end();
  }
}

const isEntrypoint =
  typeof process.argv[1] === 'string' && process.argv[1].endsWith('enable-postgis.ts');
if (isEntrypoint) {
  main().catch((error) => {
    console.error('Late-PostGIS reconciliation failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

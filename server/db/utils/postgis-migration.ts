import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const EXPECTED_GEO_TABLES = [
  'districts',
  'distribution_zones',
  'pipeline_segments',
  'infrastructure_assets',
  'flow_meters',
] as const;

export const EXPECTED_GIST_INDEXES = [
  'idx_districts_geom',
  'idx_zones_geom',
  'idx_pipelines_geom',
  'idx_assets_geom',
  'idx_meters_geom',
] as const;

export const POSTGIS_RECONCILE_SQL_PATH = 'server/db/sql/postgis_enable_and_backfill.sql';

export interface PostgisInspectionSnapshot {
  extensionInstalled: boolean;
  extensionAvailable: boolean;
  extensionVersion: string | null;
  tablesWithGeomColumn: readonly string[];
  existingGistIndexes: readonly string[];
  pendingNullGeomCount?: number;
}

export interface PostgisReconciliationPlan {
  action: 'SKIP_POSTGIS_UNAVAILABLE' | 'APPLY_RECONCILIATION' | 'NO_OP_READY';
  reason: string;
  missingGeomTables: readonly string[];
  missingGistIndexes: readonly string[];
  needsExtensionCreate: boolean;
  needsBackfill: boolean;
}

export function computeMigrationChecksum(sqlContent: string): string {
  return crypto.createHash('sha256').update(sqlContent).digest('hex');
}

export function listMigrationFiles(migrationsDir: string): string[] {
  return fs
    .readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();
}

export function loadPostgisReconcileSql(baseDir: string = process.cwd()): string {
  return fs.readFileSync(path.resolve(baseDir, POSTGIS_RECONCILE_SQL_PATH), 'utf8');
}

/**
 * Pure planner determining whether the idempotent late-PostGIS reconciliation SQL
 * should run after checksummed migrations (or via `npm run db:postgis:enable`).
 */
export function planPostgisReconciliation(
  snapshot: PostgisInspectionSnapshot,
  options: { forceBackfill?: boolean } = {},
): PostgisReconciliationPlan {
  const geomSet = new Set(snapshot.tablesWithGeomColumn);
  const indexSet = new Set(snapshot.existingGistIndexes);

  const missingGeomTables = EXPECTED_GEO_TABLES.filter((t) => !geomSet.has(t));
  const missingGistIndexes = EXPECTED_GIST_INDEXES.filter((idx) => !indexSet.has(idx));

  if (!snapshot.extensionInstalled && !snapshot.extensionAvailable) {
    return {
      action: 'SKIP_POSTGIS_UNAVAILABLE',
      reason:
        'PostGIS extension is neither installed nor available on this PostgreSQL instance. Continuing safely in GeoJSON/lat-lng fallback mode.',
      missingGeomTables,
      missingGistIndexes,
      needsExtensionCreate: false,
      needsBackfill: false,
    };
  }

  const needsExtensionCreate = !snapshot.extensionInstalled && snapshot.extensionAvailable;
  const needsBackfill =
    Boolean(options.forceBackfill) ||
    (snapshot.pendingNullGeomCount ?? 0) > 0 ||
    missingGeomTables.length > 0;

  if (needsExtensionCreate || missingGeomTables.length > 0 || missingGistIndexes.length > 0 || needsBackfill) {
    const parts: string[] = [];
    if (needsExtensionCreate) parts.push('create extension');
    if (missingGeomTables.length > 0) parts.push(`add geom columns (${missingGeomTables.join(', ')})`);
    if (missingGistIndexes.length > 0) parts.push(`add GIST indexes (${missingGistIndexes.join(', ')})`);
    if (needsBackfill && missingGeomTables.length === 0) parts.push('backfill NULL geometries');

    return {
      action: 'APPLY_RECONCILIATION',
      reason: `Late-PostGIS reconciliation required: ${parts.join('; ')}.`,
      missingGeomTables,
      missingGistIndexes,
      needsExtensionCreate,
      needsBackfill,
    };
  }

  return {
    action: 'NO_OP_READY',
    reason: 'PostGIS extension, all 5 SRID 4326 geom columns, and all 5 GIST indexes are already ready.',
    missingGeomTables: [],
    missingGistIndexes: [],
    needsExtensionCreate: false,
    needsBackfill: false,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXPECTED_GEO_TABLES,
  EXPECTED_GIST_INDEXES,
  POSTGIS_RECONCILE_SQL_PATH,
  listMigrationFiles,
  loadPostgisReconcileSql,
  planPostgisReconciliation,
} from '../../server/db/utils/postgis-migration.ts';

describe('Late-PostGIS migration strategy (Stage 9 Issue 5)', () => {
  it('plans SKIP_POSTGIS_UNAVAILABLE when PostGIS is neither installed nor available', () => {
    const plan = planPostgisReconciliation({
      extensionInstalled: false,
      extensionAvailable: false,
      extensionVersion: null,
      tablesWithGeomColumn: [],
      existingGistIndexes: [],
    });
    expect(plan.action).toBe('SKIP_POSTGIS_UNAVAILABLE');
    expect(plan.needsExtensionCreate).toBe(false);
    expect(plan.needsBackfill).toBe(false);
  });

  it('plans APPLY_RECONCILIATION when PostGIS becomes available after initial deployment', () => {
    const plan = planPostgisReconciliation({
      extensionInstalled: false,
      extensionAvailable: true,
      extensionVersion: '3.4.2',
      tablesWithGeomColumn: [],
      existingGistIndexes: [],
    });
    expect(plan.action).toBe('APPLY_RECONCILIATION');
    expect(plan.needsExtensionCreate).toBe(true);
    expect(plan.needsBackfill).toBe(true);
    expect(plan.missingGeomTables).toEqual([...EXPECTED_GEO_TABLES]);
    expect(plan.missingGistIndexes).toEqual([...EXPECTED_GIST_INDEXES]);
  });

  it('plans APPLY_RECONCILIATION for missing geom columns, missing indexes, or pending NULL backfills', () => {
    const missingIdxPlan = planPostgisReconciliation({
      extensionInstalled: true,
      extensionAvailable: true,
      extensionVersion: '3.4.2',
      tablesWithGeomColumn: [...EXPECTED_GEO_TABLES],
      existingGistIndexes: EXPECTED_GIST_INDEXES.slice(0, 3),
    });
    expect(missingIdxPlan.action).toBe('APPLY_RECONCILIATION');
    expect(missingIdxPlan.needsExtensionCreate).toBe(false);
    expect(missingIdxPlan.missingGistIndexes).toEqual(EXPECTED_GIST_INDEXES.slice(3));

    const backfillPlan = planPostgisReconciliation({
      extensionInstalled: true,
      extensionAvailable: true,
      extensionVersion: '3.4.2',
      tablesWithGeomColumn: [...EXPECTED_GEO_TABLES],
      existingGistIndexes: [...EXPECTED_GIST_INDEXES],
      pendingNullGeomCount: 12,
    });
    expect(backfillPlan.action).toBe('APPLY_RECONCILIATION');
    expect(backfillPlan.needsBackfill).toBe(true);
  });

  it('plans NO_OP_READY when extension, all 5 geom columns, and all 5 GIST indexes are ready', () => {
    const plan = planPostgisReconciliation({
      extensionInstalled: true,
      extensionAvailable: true,
      extensionVersion: '3.4.2',
      tablesWithGeomColumn: [...EXPECTED_GEO_TABLES],
      existingGistIndexes: [...EXPECTED_GIST_INDEXES],
      pendingNullGeomCount: 0,
    });
    expect(plan.action).toBe('NO_OP_READY');
    expect(plan.missingGeomTables).toEqual([]);
    expect(plan.missingGistIndexes).toEqual([]);
  });

  it('keeps numbered migrations 0000–0006 intact and reconciliation SQL standalone & non-destructive', () => {
    const migrations = listMigrationFiles(path.resolve(process.cwd(), 'server/db/migrations'));
    expect(migrations.length).toBeGreaterThanOrEqual(7);
    expect(migrations[0]).toBe('0000_initial_schema.sql');
    expect(migrations[6]).toBe('0006_geographic_geometry_backfill.sql');
    expect(migrations.some((m) => m.includes('postgis_enable_and_backfill'))).toBe(false);

    expect(fs.existsSync(path.resolve(process.cwd(), POSTGIS_RECONCILE_SQL_PATH))).toBe(true);
    const sql = loadPostgisReconcileSql();
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS');
    expect(sql).toContain('WHERE geom IS NULL');
    expect(sql).toContain('insufficient_privilege');
    expect(sql).toContain('EXCEPTION WHEN OTHERS');
    expect(sql).toContain('4326');
    expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bALTER\s+TABLE\s+\w+\s+DROP\s+COLUMN\b/i);
  });
});

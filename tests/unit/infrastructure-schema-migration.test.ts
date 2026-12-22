import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  INCIDENT_LINK_TYPES,
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
  RESERVOIR_DATA_QUALITIES,
} from '../../shared/infrastructure-intelligence.ts';
import { wrapDatabaseError } from '../../server/db/errors.ts';
import * as rootSchema from '../../server/db/schema/index.ts';
import * as infraSchema from '../../server/db/schema/infrastructure-intelligence.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');
const MIGRATION_0008_PATH = path.join(MIGRATIONS_DIR, '0008_infrastructure_intelligence_schema.sql');

describe('Stage 13 infrastructure intelligence migration & Drizzle schema', () => {
  it('orders migration 0008 immediately after 0007 without modifying prior migrations', () => {
    const migrations = listMigrationFiles(MIGRATIONS_DIR);
    expect(migrations[0]).toBe('0000_initial_schema.sql');
    expect(migrations[7]).toBe('0007_citizen_complaints_schema.sql');
    expect(migrations[8]).toBe('0008_infrastructure_intelligence_schema.sql');
  });

  it('defines additive, constraint-enforced SQL schema with immutability and least-privilege grants', () => {
    expect(fs.existsSync(MIGRATION_0008_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_0008_PATH, 'utf8');

    const executableSql = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(executableSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executableSql).not.toMatch(/\bTRUNCATE\s+TABLE\b/i);

    for (const table of [
      'infrastructure_registry_assets',
      'infrastructure_inspections',
      'infrastructure_maintenance_records',
      'reservoir_observations',
      'infrastructure_status_history',
      'infrastructure_incident_links',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }

    expect(sql).toContain('chk_infra_registry_coords_pair');
    expect(sql).toContain('trg_infra_status_history_immutable');
    expect(sql).toContain('infrastructure_status_history is append-only');
    expect(sql).toContain("rolname = 'neerguard_app'");
    expect(sql).toContain(
      'REVOKE UPDATE, DELETE, TRUNCATE ON infrastructure_status_history FROM neerguard_app',
    );
  });

  it('exports all 6 infrastructure intelligence tables from Drizzle schema matching shared enums', () => {
    expect(getTableName(infraSchema.infrastructureRegistryAssets)).toBe(
      'infrastructure_registry_assets',
    );
    expect(getTableName(infraSchema.infrastructureInspections)).toBe('infrastructure_inspections');
    expect(getTableName(infraSchema.infrastructureMaintenanceRecords)).toBe(
      'infrastructure_maintenance_records',
    );
    expect(getTableName(infraSchema.reservoirObservations)).toBe('reservoir_observations');
    expect(getTableName(infraSchema.infrastructureStatusHistory)).toBe(
      'infrastructure_status_history',
    );
    expect(getTableName(infraSchema.infrastructureIncidentLinks)).toBe(
      'infrastructure_incident_links',
    );

    expect(rootSchema.infrastructureRegistryAssets).toBe(infraSchema.infrastructureRegistryAssets);
    expect(rootSchema.infrastructureStatusHistory).toBe(infraSchema.infrastructureStatusHistory);

    expect(infraSchema.infraCategoryEnum.enumValues).toEqual([...INFRASTRUCTURE_CATEGORIES]);
    expect(infraSchema.infraHealthStatusEnum.enumValues).toEqual([...INFRASTRUCTURE_HEALTH_STATUSES]);
    expect(infraSchema.infraOperationalStatusEnum.enumValues).toEqual([
      ...INFRASTRUCTURE_OPERATIONAL_STATUSES,
    ]);
    expect(infraSchema.infraMaintenanceStatusEnum.enumValues).toEqual([
      ...INFRASTRUCTURE_MAINTENANCE_STATUSES,
    ]);
    expect(infraSchema.infraDataSourceEnum.enumValues).toEqual([...INFRASTRUCTURE_DATA_SOURCES]);
    expect(infraSchema.reservoirDataQualityEnum.enumValues).toEqual([...RESERVOIR_DATA_QUALITIES]);
    expect(infraSchema.infraIncidentLinkTypeEnum.enumValues).toEqual([...INCIDENT_LINK_TYPES]);
  });

  it('classifies infrastructure_status_history immutability trigger failures as AUDIT_IMMUTABLE', () => {
    const wrapped = wrapDatabaseError(
      new Error('infrastructure_status_history is append-only; UPDATE and DELETE are forbidden'),
      'update status history',
    );
    expect(wrapped.code).toBe('AUDIT_IMMUTABLE');
  });
});

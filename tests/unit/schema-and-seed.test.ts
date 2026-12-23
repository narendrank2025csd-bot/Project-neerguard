import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getTableName, isTable } from 'drizzle-orm';
import * as schema from '../../server/db/schema/index.ts';
import { buildSyntheticDataset } from '../../server/db/seed/index.ts';
import { wouldCreateHierarchyCycle } from '../../server/db/utils/hierarchy.ts';

describe('Database schema & migration parity', () => {
  it('defines 29 base tables in 0000, meter_window_schedules in 0004, 6 complaint tables in 0007, 6 infrastructure tables in 0008, 3 data import tables in 0009, 5 directory tables in 0011, 2 water resource workflow tables in 0013, and 2 government source registry tables in 0014 matching Drizzle schema', () => {
    const drizzleTableNames = Object.values(schema)
      .filter((entry) => isTable(entry))
      .map((table) => getTableName(table))
      .sort();

    const migration0000 = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0000_initial_schema.sql'),
      'utf8',
    );
    const migration0004 = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0004_water_intelligence_schema.sql'),
      'utf8',
    );
    const migration0007 = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0007_citizen_complaints_schema.sql'),
      'utf8',
    );
    const migration0008 = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0008_infrastructure_intelligence_schema.sql'),
      'utf8',
    );
    const migration0009 = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0009_data_imports_schema.sql'),
      'utf8',
    );
    const migration0011 = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'server/db/migrations/0011_tn_admin_directory_and_complaint_locations.sql',
      ),
      'utf8',
    );
    const migration0013 = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'server/db/migrations/0013_water_resource_management.sql',
      ),
      'utf8',
    );
    const migration0014 = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'server/db/migrations/0014_government_source_registry.sql',
      ),
      'utf8',
    );
    const baseTables = [...migration0000.matchAll(/^CREATE TABLE ([a-z_]+) \(/gm)].map(
      (match) => match[1],
    );
    const stage7Tables = [
      ...migration0004.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const stage12Tables = [
      ...migration0007.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const stage13Tables = [
      ...migration0008.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const stage14Tables = [
      ...migration0009.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const stage15bTables = [
      ...migration0011.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const phase5Tables = [
      ...migration0013.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);
    const phase6Tables = [
      ...migration0014.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);

    expect(baseTables.length).toBe(29);
    expect(stage7Tables).toEqual(['meter_window_schedules']);
    expect(stage12Tables).toEqual([
      'citizen_complaints',
      'complaint_public_updates',
      'complaint_assignments',
      'complaint_investigations',
      'complaint_corrective_actions',
      'complaint_audit_events',
    ]);
    expect(stage13Tables).toEqual([
      'infrastructure_registry_assets',
      'infrastructure_inspections',
      'infrastructure_maintenance_records',
      'reservoir_observations',
      'infrastructure_status_history',
      'infrastructure_incident_links',
    ]);
    expect(stage14Tables).toEqual([
      'data_import_batches',
      'data_import_rows',
      'data_import_audit_events',
    ]);
    expect(stage15bTables).toEqual([
      'tn_admin_districts',
      'tn_admin_subdivisions',
      'tn_local_bodies',
      'tn_admin_wards',
      'tn_admin_localities',
    ]);
    expect(phase5Tables).toEqual([
      'water_resource_observations',
      'water_resource_publication_history',
    ]);
    expect(phase6Tables).toEqual([
      'government_data_sources',
      'government_source_sync_runs',
    ]);
    expect(
      [
        ...baseTables,
        ...stage7Tables,
        ...stage12Tables,
        ...stage13Tables,
        ...stage14Tables,
        ...stage15bTables,
        ...phase5Tables,
        ...phase6Tables,
      ].sort(),
    ).toEqual(drizzleTableNames);
  });

  it('includes both partial unique indexes for nullable external_event_id telemetry idempotency', () => {
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0000_initial_schema.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('WHERE external_event_id IS NOT NULL');
    expect(migrationSql).toContain('WHERE external_event_id IS NULL');
    expect(migrationSql).toContain('chk_telemetry_has_measurement');
  });

  it('includes database-level audit immutability trigger', () => {
    const auditSql = fs.readFileSync(
      path.resolve(process.cwd(), 'server/db/migrations/0002_audit_immutability.sql'),
      'utf8',
    );
    expect(auditSql).toContain('BEFORE UPDATE OR DELETE ON audit_logs');
    expect(auditSql).toContain('REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs');
  });
});

describe('Deterministic synthetic Tamil Nadu dataset integrity', () => {
  it('produces byte-identical records across repeated invocations', () => {
    const first = buildSyntheticDataset();
    const second = buildSyntheticDataset();
    expect(first.checksumSha256).toBe(second.checksumSha256);
    expect(first.telemetry).toEqual(second.telemetry);
    expect(first.balanceSnapshots).toEqual(second.balanceSnapshots);
  });

  it('maintains valid foreign keys, zero hierarchy cycles, and SYNTHETIC_DEMO provenance', () => {
    const dataset = buildSyntheticDataset();
    const utilityIds = new Set(dataset.utilities.map((u) => u.id));
    const districtIds = new Set(dataset.districts.map((d) => d.id));
    const adminUnitIds = new Set(dataset.adminUnits.map((a) => a.id));
    const zoneIds = new Set(dataset.zones.map((z) => z.id));
    const meterIds = new Set(dataset.meters.map((m) => m.id));

    expect(dataset.districts.map((d) => d.nameEn).sort()).toEqual([
      'Chennai',
      'Coimbatore',
      'Madurai',
      'Tiruchirappalli',
    ]);

    for (const district of dataset.districts) {
      expect(utilityIds.has(district.primaryUtilityId)).toBe(true);
      if (district.bulkProviderUtilityId) {
        expect(utilityIds.has(district.bulkProviderUtilityId)).toBe(true);
      }
    }

    for (const unit of dataset.adminUnits) {
      expect(districtIds.has(unit.districtId)).toBe(true);
      expect(utilityIds.has(unit.utilityId)).toBe(true);
      expect(wouldCreateHierarchyCycle(dataset.adminUnits, unit.id, unit.parentId)).toBe(false);
    }

    for (const zone of dataset.zones) {
      expect(districtIds.has(zone.districtId)).toBe(true);
      expect(adminUnitIds.has(zone.adminUnitId)).toBe(true);
    }

    for (const row of dataset.telemetry) {
      expect(meterIds.has(row.meterId)).toBe(true);
      expect(zoneIds.has(row.zoneId)).toBe(true);
      expect(row.dataOrigin).toBe('SYNTHETIC_DEMO');
    }

    for (const snap of dataset.balanceSnapshots) {
      expect(zoneIds.has(snap.zoneId)).toBe(true);
      expect(snap.result.isMeasuredLeakage).toBe(false);
      expect(snap.result.calculationBasis).toBe('DERIVED_BALANCE');
    }

    // Ensure synthetic scenarios represent diverse causes rather than calling everything leakage
    const hypotheses = new Set(dataset.anomalies.map((a) => a.causeHypothesis));
    expect(hypotheses.has('PHYSICAL_LEAKAGE')).toBe(true);
    expect(hypotheses.has('METER_INACCURACY')).toBe(true);
    expect(hypotheses.has('UNBILLED_AUTHORIZED')).toBe(true);
    expect(hypotheses.has('BILLING_LAG')).toBe(true);
  });
});

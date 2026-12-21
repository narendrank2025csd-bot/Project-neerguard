import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getTableName, isTable } from 'drizzle-orm';
import * as schema from '../../server/db/schema/index.ts';
import { buildSyntheticDataset } from '../../server/db/seed/index.ts';
import { wouldCreateHierarchyCycle } from '../../server/db/utils/hierarchy.ts';

describe('Database schema & migration parity', () => {
  it('defines 29 base tables in 0000 plus meter_window_schedules in 0004 matching Drizzle schema', () => {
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
    const baseTables = [...migration0000.matchAll(/^CREATE TABLE ([a-z_]+) \(/gm)].map(
      (match) => match[1],
    );
    const stage7Tables = [
      ...migration0004.matchAll(/^CREATE TABLE IF NOT EXISTS ([a-z_]+) \(/gm),
    ].map((match) => match[1]);

    expect(baseTables.length).toBe(29);
    expect(stage7Tables).toEqual(['meter_window_schedules']);
    expect([...baseTables, ...stage7Tables].sort()).toEqual(drizzleTableNames);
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

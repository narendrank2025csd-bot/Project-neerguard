import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { UNIFIED_DATA_ORIGINS } from '../../shared/enums.ts';
import {
  defaultObservationMethodForOrigin,
  isProvenanceTransitionAllowed,
  isSyntheticOrigin,
  isVerifiedOperationalOrigin,
  mapLegacyDataOrigin,
  mapLegacyInfraDataSource,
  provenanceMetaSchema,
} from '../../shared/provenance.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');
const MIGRATION_0010_PATH = path.join(MIGRATIONS_DIR, '0010_unified_provenance_taxonomy.sql');

describe('Data provenance schema validation', () => {
  it('accepts strict provenance metadata with separated origin and calculation basis', () => {
    const parsed = provenanceMetaSchema.safeParse({
      batchCode: 'SYNTH-TN-DEMO-V1',
      dataOrigin: 'SYNTHETIC_DEMO',
      calculationBasis: 'DERIVED_BALANCE',
      qualityFlag: 'SIMULATED',
      isSynthetic: true,
      recordedAt: '2026-12-20T12:00:00Z',
      sourceLabel: 'Synthetic Tamil Nadu DMA Development Batch',
    });

    expect(parsed.success).toBe(true);
    expect(isSyntheticOrigin('SYNTHETIC_DEMO')).toBe(true);
    expect(isSyntheticOrigin('SENSOR_IOT')).toBe(false);
  });

  it('rejects unknown fields to prevent injection of unvalidated provenance attributes', () => {
    const parsed = provenanceMetaSchema.safeParse({
      batchCode: 'LIVE-001',
      dataOrigin: 'SENSOR_IOT',
      calculationBasis: 'MEASURED',
      qualityFlag: 'VERIFIED',
      isSynthetic: false,
      recordedAt: '2026-12-20T12:00:00Z',
      sourceLabel: 'Field Flow Meter',
      injectedField: 'bad',
    });

    expect(parsed.success).toBe(false);
  });

  it('maps legacy provenance values explicitly without auto-promotion', () => {
    expect(UNIFIED_DATA_ORIGINS).toEqual([
      'SYNTHETIC_DEMO',
      'MANUAL_ENTRY',
      'IMPORTED_UNVERIFIED',
      'VERIFIED_IMPORT',
      'LIVE_OPERATIONAL',
      'SENSOR_IOT',
    ]);

    const imported = mapLegacyDataOrigin('IMPORTED_OPERATIONAL');
    expect(imported.canonicalOrigin).toBe('IMPORTED_UNVERIFIED');
    expect(imported.verificationStatus).toBe('UNVERIFIED');
    expect(imported.connectivityStatus).toBe('NOT_CONNECTED');
    expect(imported.legacyOrigin).toBe('IMPORTED_OPERATIONAL');

    const sensor = mapLegacyDataOrigin('SENSOR_IOT');
    expect(sensor.canonicalOrigin).toBe('SENSOR_IOT');
    expect(sensor.verificationStatus).toBe('UNVERIFIED');
    expect(sensor.connectivityStatus).toBe('UNKNOWN');

    const unknownInfra = mapLegacyInfraDataSource('UNKNOWN_LEGACY_TAG');
    expect(unknownInfra.canonicalOrigin).toBe('IMPORTED_UNVERIFIED');
    expect(unknownInfra.verificationStatus).toBe('UNVERIFIED');
  });

  it('enforces transition rules and prevents synthetic promotion', () => {
    expect(
      isProvenanceTransitionAllowed('SYNTHETIC_DEMO', 'VERIFIED_IMPORT', {
        authorisedVerification: true,
      }),
    ).toBe(false);
    expect(
      isProvenanceTransitionAllowed('SYNTHETIC_DEMO', 'LIVE_OPERATIONAL', {
        authorisedVerification: true,
      }),
    ).toBe(false);
    expect(isProvenanceTransitionAllowed('IMPORTED_UNVERIFIED', 'VERIFIED_IMPORT')).toBe(false);
    expect(
      isProvenanceTransitionAllowed('IMPORTED_UNVERIFIED', 'VERIFIED_IMPORT', {
        authorisedVerification: true,
      }),
    ).toBe(true);
    expect(isProvenanceTransitionAllowed('SENSOR_IOT', 'LIVE_OPERATIONAL')).toBe(false);
    expect(
      isProvenanceTransitionAllowed('SENSOR_IOT', 'LIVE_OPERATIONAL', {
        authorisedVerification: true,
      }),
    ).toBe(true);

    expect(isVerifiedOperationalOrigin('SYNTHETIC_DEMO', 'VERIFIED')).toBe(false);
    expect(isVerifiedOperationalOrigin('IMPORTED_UNVERIFIED', 'VERIFIED')).toBe(false);
    expect(isVerifiedOperationalOrigin('VERIFIED_IMPORT', 'UNVERIFIED')).toBe(false);
    expect(isVerifiedOperationalOrigin('VERIFIED_IMPORT', 'VERIFIED')).toBe(true);
    expect(defaultObservationMethodForOrigin('SYNTHETIC_DEMO')).toBe('SYNTHETIC_GENERATOR');
  });

  it('orders forward-only migration 0010 after 0009 without destructive DDL', () => {
    const migrations = listMigrationFiles(MIGRATIONS_DIR);
    expect(migrations[9]).toBe('0009_data_imports_schema.sql');
    expect(migrations[10]).toBe('0010_unified_provenance_taxonomy.sql');

    const sql = fs.readFileSync(MIGRATION_0010_PATH, 'utf8');
    const executable = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(executable).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executable).not.toMatch(/\bTRUNCATE\s+TABLE\b/i);
    expect(executable).not.toMatch(/\bDROP\s+COLUMN\b/i);
    expect(sql).toContain('chk_reservoir_obs_no_verified_synthetic');
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'IMPORTED_UNVERIFIED'");
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'SENSOR_IOT'");
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_MEASUREMENT_UNITS,
  METRIC_UNIT_RULES,
  WATER_MEASUREMENT_TYPES,
  WATER_RESOURCE_CATEGORIES,
  computeResourceCompleteness,
  isEligibleForPublicExposure,
  isVerificationStatusValidForPublication,
  recordWaterMeasurementSchema,
  validateMeasurementCompatibility,
} from '../../shared/water-resources.ts';
import { INFRASTRUCTURE_CATEGORIES } from '../../shared/infrastructure-intelligence.ts';
import { wrapDatabaseError } from '../../server/db/errors.ts';
import {
  infraCategoryEnum,
  infrastructureRegistryAssets,
  waterMeasurementTypeEnum,
  waterPublicationStatusEnum,
  waterResourceObservations,
  waterResourcePublicationHistory,
  waterWorkflowActionEnum,
} from '../../server/db/schema/infrastructure-intelligence.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';

describe('Phase 5 — Water Resource Management Unit Tests', () => {
  describe('Migration 0013 and Drizzle schema parity', () => {
    it('maintains forward-only additive migration 0013 without destructive DDL', () => {
      const migrationsDir = path.resolve(process.cwd(), 'server/db/migrations');
      const files = listMigrationFiles(migrationsDir);
      expect(files[12]).toBe('0012_public_beta_readiness.sql');
      expect(files[13]).toBe('0013_water_resource_management.sql');

      const sql = fs.readFileSync(
        path.join(migrationsDir, '0013_water_resource_management.sql'),
        'utf8',
      );
      expect(sql).not.toMatch(/^\s*(DROP\s+TABLE|TRUNCATE\s+|DELETE\s+FROM)/im);
      expect(sql).toContain("ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'LAKE'");
      expect(sql).toContain("ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'TANK_POND'");
      expect(sql).toContain("ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'RIVER_STATION'");
      expect(sql).toContain(
        "ALTER TYPE infra_category ADD VALUE IF NOT EXISTS 'GROUNDWATER_STATION'",
      );
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS water_resource_observations');
      expect(sql).toContain('CREATE TABLE IF NOT EXISTS water_resource_publication_history');
      expect(sql).toContain('chk_infra_registry_no_verified_synthetic');
      expect(sql).toContain('chk_infra_registry_no_published_synthetic');
      expect(sql).toContain('chk_infra_registry_published_requires_verified');
      expect(sql).toContain('chk_infra_registry_sod_verify');
      expect(sql).toContain('chk_infra_registry_sod_publish');
      expect(sql).toContain('chk_wro_no_verified_synthetic');
      expect(sql).toContain('chk_wro_no_published_synthetic');
      expect(sql).toContain('chk_wro_published_requires_verified');
      expect(sql).toContain('chk_wro_sod_verify');
      expect(sql).toContain('chk_wro_sod_publish');
      expect(sql).toContain('chk_wro_correction_reason');
      expect(sql).toContain('trg_wro_immutable_values');
      expect(sql).toContain('trg_wro_no_delete');
      expect(sql).toContain('trg_wrph_immutable');
      expect(sql).toContain('GRANT SELECT, INSERT ON water_resource_publication_history');
      expect(sql).toContain('REVOKE UPDATE, DELETE, TRUNCATE ON water_resource_publication_history');
    });

    it('keeps Drizzle enums and tables aligned with shared contracts and migration 0013', () => {
      for (const cat of WATER_RESOURCE_CATEGORIES) {
        expect(INFRASTRUCTURE_CATEGORIES).toContain(cat);
        expect(infraCategoryEnum.enumValues).toContain(cat);
      }
      expect(waterPublicationStatusEnum.enumValues).toEqual(['DRAFT', 'PUBLISHED', 'UNPUBLISHED']);
      expect(waterMeasurementTypeEnum.enumValues).toEqual([...WATER_MEASUREMENT_TYPES]);
      expect(waterWorkflowActionEnum.enumValues).toContain('CORRECTION_SUBMITTED');
      expect(waterWorkflowActionEnum.enumValues).toContain('RESOURCE_PUBLISHED');
      expect(waterWorkflowActionEnum.enumValues).toContain('DEACTIVATED');

      expect(infrastructureRegistryAssets.isActive).toBeDefined();
      expect(infrastructureRegistryAssets.sourceProvider).toBeDefined();
      expect(infrastructureRegistryAssets.sourceReference).toBeDefined();
      expect(infrastructureRegistryAssets.verificationStatus).toBeDefined();
      expect(infrastructureRegistryAssets.publicationStatus).toBeDefined();
      expect(waterResourceObservations.supersedesObservationId).toBeDefined();
      expect(waterResourceObservations.correctionReason).toBeDefined();
      expect(waterResourcePublicationHistory.action).toBeDefined();
    });

    it('classifies immutability trigger exceptions as AUDIT_IMMUTABLE', () => {
      const histErr = wrapDatabaseError(
        {
          message:
            'water_resource_publication_history is append-only; UPDATE and DELETE are forbidden',
        },
        'updateHistory',
      );
      expect(histErr.code).toBe('AUDIT_IMMUTABLE');

      const obsErr = wrapDatabaseError(
        {
          message:
            'water_resource_observations measurements are immutable; submit a correction record instead',
        },
        'updateObservation',
      );
      expect(obsErr.code).toBe('AUDIT_IMMUTABLE');
    });
  });

  describe('Strict metric-to-unit compatibility matrix', () => {
    it('accepts valid metric/unit/value combinations across all 10 measurement types', () => {
      expect(ALL_MEASUREMENT_UNITS.length).toBeGreaterThan(0);
      expect(validateMeasurementCompatibility('WATER_LEVEL', 21.5, 'm')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('WATER_LEVEL', 70.2, 'ft')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('STORAGE_VOLUME', 65.4, 'MCM')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('STORAGE_VOLUME', 2.31, 'TMC')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('STORAGE_PERCENT', 84.5, '%')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('INFLOW_RATE', 120, 'cusecs')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('OUTFLOW_RATE', 80, 'm3/s')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('RIVER_DISCHARGE', 450, 'cusecs')).toEqual({
        ok: true,
      });
      expect(validateMeasurementCompatibility('GROUNDWATER_DEPTH', 12.4, 'm bgl')).toEqual({
        ok: true,
      });
      expect(validateMeasurementCompatibility('GROUNDWATER_ELEVATION', 45.2, 'm amsl')).toEqual({
        ok: true,
      });
      expect(validateMeasurementCompatibility('WATER_QUALITY_PH', 7.2, 'pH')).toEqual({ ok: true });
      expect(validateMeasurementCompatibility('WATER_QUALITY_TDS', 380, 'mg/L')).toEqual({
        ok: true,
      });

      for (const type of WATER_MEASUREMENT_TYPES) {
        const rule = METRIC_UNIT_RULES[type];
        expect(rule.allowedUnits).toContain(rule.defaultUnit);
      }
    });

    it('rejects incompatible units with INCOMPATIBLE_MEASUREMENT_UNIT', () => {
      const checks: Array<[Parameters<typeof validateMeasurementCompatibility>[0], number, string]> =
        [
          ['WATER_LEVEL', 20, 'MCM'],
          ['STORAGE_VOLUME', 50, 'pH'],
          ['STORAGE_PERCENT', 50, 'm'],
          ['RIVER_DISCHARGE', 100, 'mg/L'],
          ['GROUNDWATER_DEPTH', 10, 'cusecs'],
          ['WATER_QUALITY_PH', 7, 'mg/L'],
          ['WATER_QUALITY_TDS', 400, '%'],
        ];
      for (const [type, val, unit] of checks) {
        const result = validateMeasurementCompatibility(type, val, unit);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe('INCOMPATIBLE_MEASUREMENT_UNIT');
        }
      }
    });

    it('rejects out-of-range measurements with MEASUREMENT_OUT_OF_RANGE', () => {
      expect(validateMeasurementCompatibility('WATER_QUALITY_PH', 15, 'pH')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('WATER_QUALITY_PH', -0.5, 'pH')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('STORAGE_PERCENT', 101, '%')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('STORAGE_PERCENT', -1, '%')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(
        validateMeasurementCompatibility('GROUNDWATER_ELEVATION', -150, 'm amsl'),
      ).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('WATER_QUALITY_TDS', 60000, 'mg/L')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('RIVER_DISCHARGE', -10, 'm3/s')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
      expect(validateMeasurementCompatibility('GROUNDWATER_DEPTH', 1500, 'm bgl')).toMatchObject({
        ok: false,
        code: 'MEASUREMENT_OUT_OF_RANGE',
      });
    });

    it('requires correctionReason in recordWaterMeasurementSchema when superseding an observation', () => {
      const missingReason = recordWaterMeasurementSchema.safeParse({
        measurementType: 'WATER_LEVEL',
        value: 20.1,
        unit: 'm',
        observedAt: '2026-12-20T08:00:00.000Z',
        supersedesObservationId: 'obs-123',
      });
      expect(missingReason.success).toBe(false);

      const validCorrection = recordWaterMeasurementSchema.safeParse({
        measurementType: 'WATER_LEVEL',
        value: 20.1,
        unit: 'm',
        observedAt: '2026-12-20T08:00:00.000Z',
        supersedesObservationId: 'obs-123',
        correctionReason: 'Recalibrated gauge reading confirmed by field engineer.',
      });
      expect(validCorrection.success).toBe(true);
    });
  });

  describe('Completeness scoring and public exposure eligibility', () => {
    it('computes 100% completeness only when all metadata and observations are present', () => {
      const complete = computeResourceCompleteness({
        nameEn: 'Poondi Reservoir',
        nameTa: 'பூண்டி நீர்த்தேக்கம்',
        lat: 13.19,
        lng: 79.86,
        capacityValue: 91.49,
        sourceProvider: 'TN WRD',
        sourceReference: 'WRD-POONDI-01',
        installationDate: '1944-01-01',
        observationCount: 3,
      });
      expect(complete).toEqual({
        scorePct: 100,
        isComplete: true,
        missingFields: [],
      });

      const partial = computeResourceCompleteness({
        nameEn: 'Draft Tank',
        nameTa: '',
        lat: null,
        lng: null,
        capacityValue: null,
        sourceProvider: null,
        sourceReference: '',
        installationDate: null,
        observationCount: 0,
      });
      expect(partial.isComplete).toBe(false);
      expect(partial.scorePct).toBe(0);
      expect(partial.missingFields).toEqual([
        'BILINGUAL_NAME',
        'COORDINATES',
        'CAPACITY',
        'SOURCE_PROVIDER',
        'SOURCE_REFERENCE',
        'INSTALLATION_DATE',
        'OBSERVATIONS',
      ]);
    });

    it('strictly blocks inactive, unverified, draft, unpublished, and synthetic records from public exposure', () => {
      expect(
        isEligibleForPublicExposure({
          isActive: true,
          dataOrigin: 'MANUAL_ENTRY',
          verificationStatus: 'VERIFIED',
          publicationStatus: 'PUBLISHED',
        }),
      ).toBe(true);

      expect(
        isEligibleForPublicExposure({
          isActive: false,
          dataOrigin: 'MANUAL_ENTRY',
          verificationStatus: 'VERIFIED',
          publicationStatus: 'PUBLISHED',
        }),
      ).toBe(false);

      expect(
        isEligibleForPublicExposure({
          isActive: true,
          dataOrigin: 'SYNTHETIC_DEMO',
          verificationStatus: 'VERIFIED',
          publicationStatus: 'PUBLISHED',
        }),
      ).toBe(false);

      expect(
        isEligibleForPublicExposure({
          isActive: true,
          dataOrigin: 'MANUAL_ENTRY',
          verificationStatus: 'PENDING_VERIFICATION',
          publicationStatus: 'PUBLISHED',
        }),
      ).toBe(false);

      expect(
        isEligibleForPublicExposure({
          isActive: true,
          dataOrigin: 'MANUAL_ENTRY',
          verificationStatus: 'VERIFIED',
          publicationStatus: 'DRAFT',
        }),
      ).toBe(false);

      expect(
        isEligibleForPublicExposure({
          isActive: true,
          dataOrigin: 'MANUAL_ENTRY',
          verificationStatus: 'VERIFIED',
          publicationStatus: 'UNPUBLISHED',
        }),
      ).toBe(false);

      expect(isVerificationStatusValidForPublication('SYNTHETIC_DEMO', 'VERIFIED')).toBe(false);
      expect(isVerificationStatusValidForPublication('MANUAL_ENTRY', 'PENDING_VERIFICATION')).toBe(
        false,
      );
      expect(isVerificationStatusValidForPublication('VERIFIED_IMPORT', 'VERIFIED')).toBe(true);
    });
  });
});

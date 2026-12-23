import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  isInMemoryDemoAllowed,
  loadEnv,
  resolveApplicationDataMode,
} from '../../server/config/env.ts';
import {
  createInMemoryInfrastructureRepository,
  createUnconfiguredInfrastructureRepository,
  type InfrastructureRepository,
} from '../../server/db/repositories/infrastructure-intelligence.repository.ts';
import { createUnconfiguredDataImportRepository } from '../../server/db/repositories/data-imports.repository.ts';
import {
  createSeedInfrastructureAssets,
  InfrastructureIntelligenceService,
} from '../../server/services/infrastructure-intelligence.service.ts';
import { DataImportsService } from '../../server/services/data-imports.service.ts';
import { uploadDataImportSchema } from '../../shared/data-imports.ts';
import {
  TN_DISTRICT_REFERENCE_META,
  TN_DISTRICTS_REFERENCE,
  isValidTnDistrictCode,
} from '../../shared/tn-districts.ts';
import { DataReadinessStrip } from '../../src/features/data-imports/DataReadinessStrip.tsx';
import { ReservoirIntelligencePanel } from '../../src/features/infrastructure-intelligence/ReservoirIntelligencePanel.tsx';
import { getMessages } from '../../src/i18n/index.ts';

const STATEWIDE_SCOPE = { districtIds: [], zoneIds: [], hasStatewideRead: true };
const ENGINEER_ACTOR = { userId: 'eng-test-1', role: 'ENGINEER' as const };

function makeEmptyPostgresInfraRepo(): InfrastructureRepository {
  return {
    mode: 'POSTGRES',
    async listAll() {
      return [];
    },
    async findByRef() {
      return null;
    },
    async findObservationById() {
      return null;
    },
    async create() {
      throw new Error('not needed');
    },
    async update() {
      throw new Error('not needed');
    },
    async updateStatus() {
      throw new Error('not needed');
    },
    async setAssetActive() {
      throw new Error('not needed');
    },
    async addInspection() {
      throw new Error('not needed');
    },
    async addMaintenance() {
      throw new Error('not needed');
    },
    async addReservoirObservation() {
      throw new Error('not needed');
    },
    async addWaterObservation() {
      throw new Error('not needed');
    },
    async verifyWaterObservation() {
      throw new Error('not needed');
    },
    async publishWaterObservation() {
      throw new Error('not needed');
    },
    async unpublishWaterObservation() {
      throw new Error('not needed');
    },
    async verifyAsset() {
      throw new Error('not needed');
    },
    async publishAsset() {
      throw new Error('not needed');
    },
    async unpublishAsset() {
      throw new Error('not needed');
    },
    async linkIncident() {
      throw new Error('not needed');
    },
    async unlinkIncident() {
      throw new Error('not needed');
    },
  };
}

describe('Stage 15A — Synthetic isolation, district reference, provenance & honest UI states', () => {
  it('forces ENABLE_IN_MEMORY_DEMO off in production environments', () => {
    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      PORT: '3000',
      APP_URL: 'https://neerguard.example',
      ENABLE_IN_MEMORY_DEMO: 'true',
      SQL_HOST: '',
      SQL_DB_NAME: '',
      SQL_USER: '',
    });
    expect(isInMemoryDemoAllowed(prodEnv)).toBe(false);
    expect(resolveApplicationDataMode(prodEnv)).toBe('UNCONFIGURED_FAIL_CLOSED');

    const devDemoEnv = loadEnv({
      NODE_ENV: 'development',
      PORT: '3000',
      APP_URL: 'http://localhost:3000',
      ENABLE_IN_MEMORY_DEMO: 'true',
      SQL_HOST: '',
      SQL_DB_NAME: '',
      SQL_USER: '',
    });
    expect(isInMemoryDemoAllowed(devDemoEnv)).toBe(true);
    expect(resolveApplicationDataMode(devDemoEnv)).toBe('IN_MEMORY_DEMO');
  });

  it('maintains 38 Tamil Nadu administrative districts without synthetic water metrics', () => {
    expect(TN_DISTRICTS_REFERENCE).toHaveLength(38);
    expect(TN_DISTRICT_REFERENCE_META.verificationStatus).toBe('PENDING_OFFICIAL_SYNC');
    expect(isValidTnDistrictCode('TN-CHE')).toBe(true);
    expect(isValidTnDistrictCode('TN-SLM')).toBe(true);
    expect(isValidTnDistrictCode('TN-TVL')).toBe(true);
    expect(isValidTnDistrictCode('TN-XXX')).toBe(false);
    for (const d of TN_DISTRICTS_REFERENCE) {
      expect(d.nameEn.length).toBeGreaterThan(1);
      expect(d.nameTa.length).toBeGreaterThan(1);
      expect('populationEst' in d).toBe(false);
      expect('storagePct' in d).toBe(false);
    }
  });

  it('keeps full provenance on synthetic seed reservoir observations', () => {
    const seeded = createSeedInfrastructureAssets();
    const obsList = seeded.flatMap((a) => a.reservoirObservations);
    expect(obsList.length).toBeGreaterThanOrEqual(6);
    for (const obs of obsList) {
      expect(obs.dataSource).toBe('SYNTHETIC_DEMO');
      expect(obs.dataQuality).toBe('SIMULATED');
      expect(obs.observationMethod).toBe('SYNTHETIC_GENERATOR');
      expect(obs.verificationStatus).toBe('UNVERIFIED');
      expect(obs.sourceId).toBe('synth-tn-demo-v1');
      expect(obs.sourceName).toBeTruthy();
      expect(obs.ingestedAt).toBeTruthy();
    }
  });

  it('returns empty honest null-metric overview when PostgreSQL has no records', async () => {
    const service = new InfrastructureIntelligenceService(makeEmptyPostgresInfraRepo());
    const overview = await service.getOverview(STATEWIDE_SCOPE);
    expect(overview.persistenceMode).toBe('POSTGRES');
    expect(overview.totalAssets).toBe(0);
    expect(overview.hasSyntheticData).toBe(false);
    expect(overview.totalReservoirCapacityMcm).toBeNull();
    expect(overview.totalReservoirStoredMcm).toBeNull();
    expect(overview.averageReservoirStoragePct).toBeNull();
  });

  it('fails closed with 503 DATABASE_NOT_CONFIGURED in unconfigured mode', async () => {
    const infraService = new InfrastructureIntelligenceService(
      createUnconfiguredInfrastructureRepository(),
    );
    await expect(infraService.listAssets(STATEWIDE_SCOPE)).rejects.toMatchObject({
      statusCode: 503,
      code: 'DATABASE_NOT_CONFIGURED',
    });

    const importService = new DataImportsService(
      infraService,
      createUnconfiguredDataImportRepository(),
    );
    await expect(importService.listBatches(STATEWIDE_SCOPE)).rejects.toMatchObject({
      statusCode: 503,
      code: 'DATABASE_NOT_CONFIGURED',
    });
  });

  it('blocks synthetic reservoir observations from receiving VERIFIED or MEASURED status', async () => {
    const service = new InfrastructureIntelligenceService(
      createInMemoryInfrastructureRepository(createSeedInfrastructureAssets()),
    );

    await expect(
      service.recordReservoirObservation(STATEWIDE_SCOPE, 'TN-CHE-RES-01', ENGINEER_ACTOR, {
        recordedAt: '2026-12-22T06:00:00.000Z',
        storedVolumeMcm: 70,
        dataQuality: 'SIMULATED',
        dataSource: 'SYNTHETIC_DEMO',
        verificationStatus: 'VERIFIED',
      }),
    ).rejects.toMatchObject({ code: 'SYNTHETIC_VERIFICATION_FORBIDDEN' });

    await expect(
      service.recordReservoirObservation(STATEWIDE_SCOPE, 'TN-CHE-RES-01', ENGINEER_ACTOR, {
        recordedAt: '2026-12-22T06:00:00.000Z',
        storedVolumeMcm: 70,
        dataQuality: 'MEASURED',
        dataSource: 'SYNTHETIC_DEMO',
      }),
    ).rejects.toMatchObject({ code: 'SYNTHETIC_MEASURED_FORBIDDEN' });

    await expect(
      service.recordReservoirObservation(STATEWIDE_SCOPE, 'TN-CHE-RES-01', ENGINEER_ACTOR, {
        recordedAt: '2026-12-22T06:00:00.000Z',
        storedVolumeMcm: 70,
        dataQuality: 'PROVISIONAL',
        dataSource: 'IMPORTED_UNVERIFIED',
        verificationStatus: 'VERIFIED',
      }),
    ).rejects.toMatchObject({ code: 'UNVERIFIED_SOURCE_MISMATCH' });
  });

  it('defaults CSV imports to IMPORTED_UNVERIFIED and excludes them from verified operational counts', async () => {
    const parsed = uploadDataImportSchema.parse({
      datasetCategory: 'RESERVOIRS',
      originalFilename: 'salem.csv',
      districtCode: 'TN-SLM',
      csvContent: 'assetRef,nameEn,nameTa,districtCode,adminJurisdiction\nTN-SLM-RES-01,Test,சோதனை,TN-SLM,Salem Corp',
    });
    expect(parsed.sourceClassification).toBe('IMPORTED_UNVERIFIED');

    const emptyInfra = new InfrastructureIntelligenceService(makeEmptyPostgresInfraRepo());
    const emptyImports = new DataImportsService(emptyInfra);
    const emptyReadiness = await emptyImports.getReadinessSummary(STATEWIDE_SCOPE);
    expect(emptyReadiness.readinessStatus).toBe('NO_DATA');
    expect(emptyReadiness.totalInfrastructureAssets).toBe(0);

    const unverifiedInfra = new InfrastructureIntelligenceService(
      createInMemoryInfrastructureRepository([]),
    );
    await unverifiedInfra.createAsset(STATEWIDE_SCOPE, ENGINEER_ACTOR, {
      assetRef: 'TN-SLM-RES-01',
      nameEn: 'Mettur Sample Import',
      nameTa: 'மேட்டூர் இறக்குமதி',
      category: 'RESERVOIR',
      districtCode: 'TN-SLM',
      adminJurisdiction: 'Salem Division',
      operationalStatus: 'OPERATIONAL',
      conditionStatus: 'GOOD',
      maintenanceStatus: 'UP_TO_DATE',
      dataSource: 'IMPORTED_UNVERIFIED',
    });
    const unverifiedImports = new DataImportsService(unverifiedInfra);
    const readiness = await unverifiedImports.getReadinessSummary(STATEWIDE_SCOPE);
    expect(readiness.verifiedAssetCount).toBe(0);
    expect(readiness.unverifiedImportAssetCount).toBe(1);
    expect(readiness.verifiedSharePct).toBe(0);
    expect(readiness.readinessStatus).toBe('PARTIALLY_VERIFIED');
  });

  it('renders honest NO_DATA readiness and does not plot missing reservoir storagePct as zero', () => {
    const t = getMessages('en');
    const stripHtml = renderToStaticMarkup(
      createElement(DataReadinessStrip, {
        t,
        readinessOverride: {
          totalInfrastructureAssets: 0,
          verifiedAssetCount: 0,
          unverifiedImportAssetCount: 0,
          manualEntryAssetCount: 0,
          sensorIotAssetCount: 0,
          syntheticAssetCount: 0,
          liveAssetCount: 0,
          mappedAssetCount: 0,
          unmappedAssetCount: 0,
          verifiedSharePct: 0,
          reservoirCount: 0,
          reservoirsWithRecentData: 0,
          totalImports: 0,
          pendingApprovalCount: 0,
          approvedAwaitingImportCount: 0,
          importedCount: 0,
          rejectedCount: 0,
          latestVerifiedImportAt: null,
          latestSyntheticUpdateAt: null,
          scadaIntegrationStatus: 'NOT_CONNECTED',
          persistenceMode: 'POSTGRES',
          readinessStatus: 'NO_DATA',
        },
      }),
    );
    expect(stripHtml).toContain('No Verified Records');
    expect(stripHtml).toContain('—');
    expect(stripHtml).not.toContain('0.0%');

    const resHtml = renderToStaticMarkup(
      createElement(ReservoirIntelligencePanel, {
        t,
        locale: 'en',
        canWrite: false,
        onSelectAssetRef: () => {},
        onRecordObservation: async () => {},
        reservoirs: [
          {
            assetRef: 'TN-SLM-RES-99',
            nameEn: 'Missing Pct Reservoir',
            nameTa: 'சதவீதம் இல்லாத நீர்த்தேக்கம்',
            districtCode: 'TN-SLM',
            districtNameEn: 'Salem',
            districtNameTa: 'சேலம்',
            storageCapacityMcm: null,
            dataSource: 'MANUAL_ENTRY',
            latestObservation: {
              id: 'obs-1',
              recordedAt: '2026-12-22T06:00:00.000Z',
              storageCapacityMcm: null,
              storedVolumeMcm: 12.5,
              storagePct: null,
              waterLevelM: null,
              inflowMld: null,
              outflowMld: null,
              dataQuality: 'PROVISIONAL',
              dataSource: 'MANUAL_ENTRY',
              recordedByUserId: 'u1',
              verificationStatus: 'UNVERIFIED',
            },
            trend: [
              {
                id: 'obs-1',
                recordedAt: '2026-12-22T06:00:00.000Z',
                storageCapacityMcm: null,
                storedVolumeMcm: 12.5,
                storagePct: null,
                waterLevelM: null,
                inflowMld: null,
                outflowMld: null,
                dataQuality: 'PROVISIONAL',
                dataSource: 'MANUAL_ENTRY',
                recordedByUserId: 'u1',
                verificationStatus: 'UNVERIFIED',
              },
            ],
          },
        ],
      }),
    );
    expect(resHtml).toContain('Unverified');
    expect(resHtml).toContain('No reservoir observations recorded yet.');
    expect(resHtml).not.toContain('0.0%');
  });
});

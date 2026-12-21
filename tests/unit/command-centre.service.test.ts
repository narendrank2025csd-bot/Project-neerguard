import { describe, expect, it } from 'vitest';
import type {
  CommandCentreAnomalyRow,
  CommandCentreDistrictRow,
  CommandCentreInspectionRow,
  CommandCentreSnapshotRow,
  CommandCentreStore,
} from '../../server/db/repositories/command-centre.repository.ts';
import { CommandCentreService } from '../../server/services/command-centre.service.ts';

function buildFixtureStore(overrides?: {
  districts?: CommandCentreDistrictRow[];
  zones?: { id: string; districtId: string }[];
  snapshots?: CommandCentreSnapshotRow[];
  anomalies?: CommandCentreAnomalyRow[];
  inspections?: CommandCentreInspectionRow[];
}): CommandCentreStore {
  const districts = overrides?.districts ?? [
    {
      id: '11111111-1111-4111-8111-111111111111',
      code: 'TN-CHN',
      nameEn: 'Chennai',
      nameTa: 'சென்னை',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      code: 'TN-CBE',
      nameEn: 'Coimbatore',
      nameTa: 'கோயம்புத்தூர்',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const zones = overrides?.zones ?? [
    { id: 'zone-chn-1', districtId: districts[0].id },
    { id: 'zone-cbe-1', districtId: districts[1].id },
  ];
  const snapshots = overrides?.snapshots ?? [
    {
      zoneId: 'zone-chn-1',
      districtId: districts[0].id,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      sivInflowKl: 12000,
      sivExportKl: 2000,
      systemInputVolumeKl: 10000,
      billedAuthorisedKl: 6500,
      unbilledAuthorisedKl: 500,
      authorisedConsumptionKl: 7000,
      nrwKl: 3500,
      ufwKl: 3000,
      apparentLossesEstKl: 800,
      estimatedResidualRealLossKl: 2200,
      uncertaintyMarginKl: 300,
      dataCompletenessPct: 92,
      confidenceScore: 81,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      zoneId: 'zone-cbe-1',
      districtId: districts[1].id,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      sivInflowKl: 5000,
      sivExportKl: 0,
      systemInputVolumeKl: 5000,
      billedAuthorisedKl: 3600,
      unbilledAuthorisedKl: 400,
      authorisedConsumptionKl: 4000,
      nrwKl: 1400,
      ufwKl: 1000,
      apparentLossesEstKl: 1200,
      // Intentionally negative residual to verify service does NOT silently clamp anomalies
      estimatedResidualRealLossKl: -200,
      uncertaintyMarginKl: 400,
      dataCompletenessPct: 80,
      confidenceScore: 60,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const anomalies = overrides?.anomalies ?? [
    {
      zoneId: 'zone-chn-1',
      districtId: districts[0].id,
      severity: 'HIGH',
      status: 'NEW',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      zoneId: 'zone-chn-1',
      districtId: districts[0].id,
      severity: 'CRITICAL',
      status: 'CONFIRMED_LEAK',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      zoneId: 'zone-cbe-1',
      districtId: districts[1].id,
      severity: 'LOW',
      status: 'RESOLVED',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const inspections = overrides?.inspections ?? [
    {
      zoneId: 'zone-chn-1',
      districtId: districts[0].id,
      status: 'IN_PROGRESS',
      dueAt: '2026-01-10T00:00:00.000Z',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      zoneId: 'zone-chn-1',
      districtId: districts[0].id,
      status: 'PENDING_VERIFICATION',
      dueAt: '2026-12-30T00:00:00.000Z',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      zoneId: 'zone-cbe-1',
      districtId: districts[1].id,
      status: 'CLOSED',
      dueAt: '2026-01-05T00:00:00.000Z',
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];

  return {
    async listAuthorizedDistricts() {
      return districts;
    },
    async loadDataset() {
      return { districts, zones, snapshots, anomalies, inspections };
    },
  };
}

describe('CommandCentreService deterministic aggregation', () => {
  it('separates NRW, UFW, apparent losses, and signed estimated residual real loss', async () => {
    const service = new CommandCentreService(buildFixtureStore());
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
      '2026-01-20T00:00:00.000Z',
    );

    expect(overview.waterBalance.isMeasuredLeakage).toBe(false);
    expect(overview.waterBalance.sivKl).toBe(15000);
    expect(overview.waterBalance.billedAuthorisedKl).toBe(10100);
    expect(overview.waterBalance.unbilledAuthorisedKl).toBe(900);
    expect(overview.waterBalance.nrwKl).toBe(4900);
    expect(overview.waterBalance.ufwKl).toBe(4000);
    expect(overview.waterBalance.apparentLossesEstKl).toBe(2000);
    expect(overview.waterBalance.estimatedResidualRealLossKl).toBe(2000);
    // RSS uncertainty: sqrt(300^2 + 400^2) = 500
    expect(overview.waterBalance.uncertaintyMarginKl).toBe(500);
    expect(overview.waterBalance.hasOverAccountedAnomaly).toBe(true);
    expect(overview.provenance.hasSyntheticData).toBe(true);
    expect(overview.provenance.dominantOrigin).toBe('SYNTHETIC_DEMO');
  });

  it('distinguishes suspected anomalies from field-confirmed leaks and counts overdue inspections', async () => {
    const service = new CommandCentreService(buildFixtureStore());
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
      '2026-01-20T00:00:00.000Z',
    );

    expect(overview.anomalies.total).toBe(3);
    expect(overview.anomalies.openCount).toBe(1);
    expect(overview.anomalies.suspectedCount).toBe(1);
    expect(overview.anomalies.confirmedLeakCount).toBe(1);
    expect(overview.anomalies.resolvedCount).toBe(1);
    expect(overview.anomalies.bySeverity.CRITICAL).toBe(1);
    expect(overview.anomalies.bySeverity.HIGH).toBe(1);

    expect(overview.inspections.total).toBe(3);
    expect(overview.inspections.activeCount).toBe(2);
    expect(overview.inspections.pendingVerificationCount).toBe(1);
    expect(overview.inspections.overdueCount).toBe(1);
    expect(overview.inspections.closedCount).toBe(1);
  });

  it('returns honest null percentages and INSUFFICIENT_DATA when zero snapshots exist', async () => {
    const service = new CommandCentreService(
      buildFixtureStore({ snapshots: [], anomalies: [], inspections: [] }),
    );
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );

    expect(overview.waterBalance.snapshotCount).toBe(0);
    expect(overview.waterBalance.nrwPct).toBeNull();
    expect(overview.waterBalance.ufwPct).toBeNull();
    expect(overview.waterBalance.estimatedResidualRealLossPct).toBeNull();
    expect(overview.waterBalance.confidenceBand).toBe('INSUFFICIENT_DATA');
    expect(overview.provenance.dominantOrigin).toBe('NONE');
    expect(overview.provenance.hasSyntheticData).toBe(false);
    expect(overview.supplyTrends).toEqual([]);
  });

  it('preserves negative residual real loss per district comparison row', async () => {
    const service = new CommandCentreService(buildFixtureStore());
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );

    const coimbatore = overview.districtComparisons.find((row) => row.code === 'TN-CBE');
    expect(coimbatore).toBeDefined();
    expect(coimbatore?.estimatedResidualRealLossKl).toBe(-200);
    expect(coimbatore?.nrwKl).toBe(1400);
    expect(coimbatore?.ufwKl).toBe(1000);
    // Negative residual triggers OVER_ACCOUNTED_SUSPECT confidence cap
    expect(coimbatore?.confidenceScore).toBeLessThanOrEqual(40);
    expect(coimbatore?.confidenceBand).toBe('LOW');
  });

  it('caps aggregate confidence at LOW (<=40) when any snapshot has a negative residual', async () => {
    const service = new CommandCentreService(buildFixtureStore());
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );

    expect(overview.waterBalance.hasOverAccountedAnomaly).toBe(true);
    expect(overview.waterBalance.avgConfidenceScore).toBeLessThanOrEqual(40);
    expect(overview.waterBalance.confidenceBand).toBe('LOW');
  });

  it('counts distinct covered days rather than full span when snapshots have gaps', async () => {
    const jan = {
      zoneId: 'zone-chn-1',
      districtId: '11111111-1111-4111-8111-111111111111',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      sivInflowKl: 31000,
      sivExportKl: 0,
      systemInputVolumeKl: 31000,
      billedAuthorisedKl: 20000,
      unbilledAuthorisedKl: 1000,
      authorisedConsumptionKl: 21000,
      nrwKl: 11000,
      ufwKl: 10000,
      apparentLossesEstKl: 2000,
      estimatedResidualRealLossKl: 8000,
      uncertaintyMarginKl: 500,
      dataCompletenessPct: 95,
      confidenceScore: 84,
      dataOrigin: 'SYNTHETIC_DEMO' as const,
    };
    const jun = {
      ...jan,
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
      systemInputVolumeKl: 30000,
      sivInflowKl: 30000,
    };
    const service = new CommandCentreService(buildFixtureStore({ snapshots: [jan, jun] }));
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );

    // 61000 kL across 61 distinct days (31 in Jan + 30 in Jun) = 1.0 MLD (not ~0.337 MLD over 181 days)
    expect(overview.waterBalance.sivMld).toBe(1);
  });

  it('disambiguates trend labels when multiple snapshots fall within the same month', async () => {
    const firstHalf = {
      zoneId: 'zone-chn-1',
      districtId: '11111111-1111-4111-8111-111111111111',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-15',
      sivInflowKl: 5000,
      sivExportKl: 0,
      systemInputVolumeKl: 5000,
      billedAuthorisedKl: 3500,
      unbilledAuthorisedKl: 200,
      authorisedConsumptionKl: 3700,
      nrwKl: 1500,
      ufwKl: 1300,
      apparentLossesEstKl: 300,
      estimatedResidualRealLossKl: 1000,
      uncertaintyMarginKl: 100,
      dataCompletenessPct: 95,
      confidenceScore: 85,
      dataOrigin: 'SYNTHETIC_DEMO' as const,
    };
    const secondHalf = {
      ...firstHalf,
      periodStart: '2026-01-16',
      periodEnd: '2026-01-31',
    };
    const service = new CommandCentreService(
      buildFixtureStore({ snapshots: [firstHalf, secondHalf] }),
    );
    const overview = await service.getOverview(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );

    expect(overview.supplyTrends.map((p) => p.label)).toEqual(['2026-01-01', '2026-01-16']);
  });
});

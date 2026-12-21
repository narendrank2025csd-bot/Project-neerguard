import { describe, expect, it } from 'vitest';
import {
  buildConsumptionIntelligence,
  buildDistributionAnalysis,
  buildNrwIntelligence,
  buildSupplyDemandIntelligence,
  classifySivState,
  selectCanonicalNonOverlappingSnapshots,
  type AnalyticsSnapshotRow,
  type AnalyticsZoneMeta,
} from '../../shared/water-intelligence-analytics.ts';
import { deriveProvenanceView } from '../../shared/water-intelligence.ts';

const ZONE: AnalyticsZoneMeta = {
  id: 'z-1',
  code: 'DMA-CHE-01',
  nameEn: 'Royapuram North',
  nameTa: 'ராயபுரம் வடக்கு',
  districtId: 'd-1',
  districtCode: 'TN-CHE',
  districtNameEn: 'Chennai',
  districtNameTa: 'சென்னை',
  estimatedConnections: 6400,
  meteredConnections: 5200,
  estimatedPopulation: 34500,
  targetSupplyMld: 5.2,
};

function makeSnap(overrides: Partial<AnalyticsSnapshotRow>): AnalyticsSnapshotRow {
  return {
    id: 's-1',
    zoneId: 'z-1',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    calculationVersion: 'IWA-TS-1.0.0',
    sivInflowKl: 156000,
    sivExportKl: 12000,
    systemInputVolumeKl: 144000,
    billedAuthorisedKl: 92500,
    unbilledAuthorisedKl: 5500,
    authorisedConsumptionKl: 98000,
    nrwKl: 51500,
    ufwKl: 46000,
    apparentLossesEstKl: 4750,
    estimatedResidualRealLossKl: 41250,
    uncertaintyMarginKl: 4200,
    dataCompletenessPct: 95,
    confidenceScore: 82,
    dominantHypothesis: 'PHYSICAL_LEAKAGE',
    diagnosticFlags: [],
    dataOrigin: 'SYNTHETIC_DEMO',
    computedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('Stage 7 Water Intelligence pure analytics', () => {
  it('excludes overlapping partial snapshots deterministically and pins calculation version', () => {
    const full = makeSnap({ id: 's-full', periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    const partial = makeSnap({ id: 's-part', periodStart: '2026-11-01', periodEnd: '2026-11-15' });
    const otherVersion = makeSnap({ id: 's-v2', calculationVersion: 'IWA-TS-2.0.0' });

    const res = selectCanonicalNonOverlappingSnapshots([partial, full, otherVersion], 'IWA-TS-1.0.0');
    expect(res.selected.map((s) => s.id)).toEqual(['s-full']);
    expect(res.meta.overlapDetected).toBe(true);
    expect(res.meta.excludedSnapshotIds).toEqual(['s-part']);
    expect(res.meta.diagnosticFlags).toContain('OVERLAPPING_SNAPSHOTS_EXCLUDED');
  });

  it('distinguishes genuine zero, missing, invalid, and negative SIV states', () => {
    expect(
      classifySivState({ inletKl: 0, exportKl: 0, observedIntervals: 24, dataCompletenessPct: 100 }),
    ).toEqual({
      sivKl: 0,
      status: 'ZERO_SIV_MEASURED',
      diagnosticFlags: ['ZERO_SIV_MEASURED'],
    });
    expect(
      classifySivState({ inletKl: null, exportKl: 0, observedIntervals: 0, dataCompletenessPct: 0 }).status,
    ).toBe('MISSING_SIV_INPUT');
    expect(
      classifySivState({ inletKl: 100, exportKl: 100, observedIntervals: 0, dataCompletenessPct: 0 }).status,
    ).toBe('INVALID_SIV');
    expect(
      classifySivState({ inletKl: 80, exportKl: 120, observedIntervals: 24, dataCompletenessPct: 100 }),
    ).toEqual({
      sivKl: -40,
      status: 'NEGATIVE_SIV_MEASURED',
      diagnosticFlags: ['INVALID_SIV', 'NEGATIVE_SIV_MEASURED'],
    });
  });

  it('applies billing-lag strictly once and disambiguates daily component rates', () => {
    const snap = makeSnap({});
    const prov = deriveProvenanceView({ origins: ['SYNTHETIC_DEMO'], calculationBasis: 'DERIVED_BALANCE' });
    const overlap = { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] };

    const out = buildConsumptionIntelligence({
      zones: [ZONE],
      snapshots: [snap],
      consumptionRecords: [
        {
          zoneId: 'z-1',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          billedMeteredKl: 82000,
          billedUnmeteredKl: 9000,
          unbilledMeteredKl: 2000,
          unbilledUnmeteredKl: 3500,
          billingLagAdjustmentKl: 1500,
          dataOrigin: 'SYNTHETIC_DEMO',
        },
      ],
      provenance: prov,
      overlap,
    });

    expect(out.billingLagAppliedOnce).toBe(true);
    expect(out.summary.billedAuthorisedKl).toBe(92500);
    expect(out.summary.unbilledAuthorisedKl).toBe(5500);
    expect(out.summary.authorisedConsumptionKl).toBe(98000);
    expect(out.summary.dailyConsumptionKl).toBe(3266.667);
    expect(out.summary.dailyBillingLagAdjustmentKl).toBe(50);
    expect(out.summary.billingLagSharePct).toBe(1.62);
  });

  it('preserves signed negative residual real losses and caps confidence LOW', () => {
    const prov = deriveProvenanceView({ origins: ['IMPORTED_OPERATIONAL'], calculationBasis: 'DERIVED_BALANCE' });
    const overlap = { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] };
    const negSnap = makeSnap({
      estimatedResidualRealLossKl: -2500,
      dominantHypothesis: 'DATA_ERROR',
      dataOrigin: 'IMPORTED_OPERATIONAL',
    });

    const nrw = buildNrwIntelligence({ zones: [ZONE], snapshots: [negSnap], provenance: prov, overlap });
    expect(nrw.isMeasuredLeakage).toBe(false);
    expect(nrw.summary.estimatedResidualRealLossKl).toBe(-2500);
    expect(nrw.summary.hasOverAccountedAnomaly).toBe(true);
    expect(nrw.summary.confidenceScore).toBeLessThanOrEqual(40);
  });

  it('computes gross DMA LPCD, target attainment, and target-vs-demand disclaimer accurately', () => {
    const prov = deriveProvenanceView({ origins: ['SYNTHETIC_DEMO'], calculationBasis: 'DERIVED_BALANCE' });
    const overlap = { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] };
    const snap = makeSnap({});

    const dist = buildDistributionAnalysis({ zones: [ZONE], snapshots: [snap], provenance: prov, overlap });
    expect(dist.summary.netDailySupplyMld).toBe(4.8);
    expect(dist.summary.grossDmaSupplyLpcd).toBeCloseTo(139.13, 1);
    expect(dist.summary.connectionMeteringCoveragePct).toBeCloseTo(81.25, 2);

    const sd = buildSupplyDemandIntelligence({ zones: [ZONE], snapshots: [snap], provenance: prov, overlap });
    expect(sd.forecastAvailable).toBe(false);
    expect(sd.summary.supplyVarianceVsTargetMld).toBe(-0.4);
  });

  it('suppresses derived rates for negative SIV and excludes uncovered zones from summary denominators', () => {
    const prov = deriveProvenanceView({ origins: ['SYNTHETIC_DEMO'], calculationBasis: 'DERIVED_BALANCE' });
    const overlap = { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] };
    const uncoveredZone: AnalyticsZoneMeta = {
      ...ZONE,
      id: 'z-2',
      code: 'DMA-CHE-02',
      estimatedPopulation: 50000,
      targetSupplyMld: 10,
    };

    const distPositive = buildDistributionAnalysis({
      zones: [ZONE, uncoveredZone],
      snapshots: [makeSnap({})],
      provenance: prov,
      overlap,
    });
    expect(distPositive.summary.grossDmaSupplyLpcd).toBeCloseTo(139.13, 1);
    expect(distPositive.summary.targetSupplyMld).toBe(5.2);

    const sd = buildSupplyDemandIntelligence({
      zones: [ZONE, uncoveredZone],
      snapshots: [makeSnap({})],
      provenance: prov,
      overlap,
    });
    expect(sd.summary.targetSupplyMld).toBe(5.2);

    const negDist = buildDistributionAnalysis({
      zones: [ZONE],
      snapshots: [makeSnap({ systemInputVolumeKl: -100, diagnosticFlags: ['INVALID_SIV'] })],
      provenance: prov,
      overlap,
    });
    expect(negDist.zones[0].sivStatus).toBe('NEGATIVE_SIV_MEASURED');
    expect(negDist.zones[0].sivMld).toBeNull();
    expect(negDist.zones[0].grossDmaSupplyLpcd).toBeNull();
    expect(negDist.summary.netDailySupplyMld).toBeNull();
  });

  it('does not mix consumption records from a different dataOrigin sharing the same period', () => {
    const snap = makeSnap({ dataOrigin: 'IMPORTED_OPERATIONAL' });
    const prov = deriveProvenanceView({ origins: ['IMPORTED_OPERATIONAL'], calculationBasis: 'DERIVED_BALANCE' });
    const overlap = { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] };

    const out = buildConsumptionIntelligence({
      zones: [ZONE],
      snapshots: [snap],
      consumptionRecords: [
        {
          zoneId: 'z-1',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          billedMeteredKl: 82000,
          billedUnmeteredKl: 9000,
          unbilledMeteredKl: 2000,
          unbilledUnmeteredKl: 3500,
          billingLagAdjustmentKl: 1500,
          dataOrigin: 'IMPORTED_OPERATIONAL',
        },
        {
          zoneId: 'z-1',
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          billedMeteredKl: 50000,
          billedUnmeteredKl: 0,
          unbilledMeteredKl: 0,
          unbilledUnmeteredKl: 0,
          billingLagAdjustmentKl: 0,
          dataOrigin: 'SYNTHETIC_DEMO',
        },
      ],
      provenance: prov,
      overlap,
    });
    expect(out.summary.billedAuthorisedKl).toBe(92500);
  });
});

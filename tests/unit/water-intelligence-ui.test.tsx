// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUserDto } from '../../shared/auth.ts';
import type { WaterIntelligenceOverviewDto } from '../../shared/water-intelligence.ts';
import { getMessages } from '../../src/i18n/index.ts';
import { WaterIntelligenceView } from '../../src/features/water-intelligence/WaterIntelligenceView.tsx';

afterEach(() => {
  cleanup();
});

const MOCK_OVERVIEW: WaterIntelligenceOverviewDto = {
  filters: {
    startDate: null,
    endDate: null,
    districtId: null,
    zoneId: null,
    dataOrigin: null,
    calculationVersion: 'IWA-TS-1.0.0',
  },
  availableZones: [
    {
      id: 'z-1',
      code: 'DMA-CHE-01',
      nameEn: 'Royapuram North',
      nameTa: 'ராயபுரம் வடக்கு',
      districtId: 'd-1',
      districtCode: 'TN-CHE',
      districtNameEn: 'Chennai',
      districtNameTa: 'சென்னை',
    },
  ],
  distribution: {
    calculationBasis: 'DERIVED_BALANCE',
    grossSupplyDisclaimer: 'Gross DMA LPCD',
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    overlap: {
      calculationVersion: 'IWA-TS-1.0.0',
      overlapDetected: true,
      excludedSnapshotIds: ['s-old'],
      diagnosticFlags: ['OVERLAPPING_SNAPSHOTS_EXCLUDED'],
    },
    summary: {
      zoneCount: 1,
      coveredDays: 30,
      netDailySupplyMld: 4.8,
      grossDmaSupplyLpcd: 139.1,
      targetSupplyMld: 5.2,
      targetSupplyAttainmentPct: 92.3,
      connectionMeteringCoveragePct: 81.3,
      avgDataCompletenessPct: 95,
    },
    trends: [],
    zones: [],
  },
  consumption: {
    calculationBasis: 'DERIVED_BALANCE',
    billingLagAppliedOnce: true,
    noCustomerCategoryNote: 'DMA level only',
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    overlap: { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] },
    summary: {
      coveredDays: 30,
      billedAuthorisedKl: 92500,
      unbilledAuthorisedKl: 5500,
      authorisedConsumptionKl: 98000,
      billingLagAdjustmentKl: 1500,
      dailyConsumptionKl: 3266.7,
      dailyBilledAuthorisedKl: 3083.3,
      dailyUnbilledAuthorisedKl: 183.3,
      dailyBilledMeteredKl: 2733.3,
      dailyBilledUnmeteredKl: 300,
      dailyUnbilledMeteredKl: 66.7,
      dailyUnbilledUnmeteredKl: 116.7,
      dailyBillingLagAdjustmentKl: 50,
      billingLagSharePct: 1.62,
    },
    trends: [],
    zones: [],
  },
  nrw: {
    calculationBasis: 'DERIVED_BALANCE',
    isMeasuredLeakage: false,
    residualDisclaimer: 'Not measured leakage',
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    overlap: { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] },
    summary: {
      sivKl: 144000,
      sivInflowKl: 156000,
      sivExportKl: 12000,
      authorisedConsumptionKl: 98000,
      nrwKl: 51500,
      nrwPct: 35.8,
      ufwKl: 46000,
      ufwPct: 31.9,
      apparentLossesEstKl: 4750,
      estimatedResidualRealLossKl: -500,
      estimatedResidualRealLossPct: -0.35,
      uncertaintyMarginKl: 4200,
      confidenceScore: 40,
      confidenceBand: 'LOW',
      hasOverAccountedAnomaly: true,
    },
    trends: [],
    zones: [],
  },
  supplyDemand: {
    calculationBasis: 'DERIVED_BALANCE',
    targetVsDemandDisclaimer: 'Target != measured demand',
    forecastAvailable: false,
    forecastNote: 'Withheld',
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    overlap: { calculationVersion: 'IWA-TS-1.0.0', overlapDetected: false, excludedSnapshotIds: [], diagnosticFlags: [] },
    summary: {
      sivMld: 4.8,
      dailyConsumptionMld: 3.27,
      targetSupplyMld: 5.2,
      recordedSupplyDemandRatioPct: 146.9,
      supplyVarianceVsTargetMld: -0.4,
      supplyVarianceVsTargetPct: -7.7,
    },
    trends: [],
    zones: [],
  },
  anomalies: {
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'MODEL_ESTIMATE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    ruleEngineVersion: 'WI-RULES-1.0.0',
    suspectedOnlyPolicyNote: 'Suspected only',
    persistedEvents: [],
    evaluatedSignals: [],
    contextWarnings: [],
    summary: {
      persistedTotal: 0,
      evaluatedTotal: 0,
      confirmedLeakCount: 0,
      byRule: {},
      bySeverity: { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
    },
  },
  dataQuality: {
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'MEASURED',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Synthetic',
    },
    summary: {
      totalExpectedSlots: 20,
      activeExpectedSlots: 10,
      totalObservedValidSlots: 10,
      activeObservedValidSlots: 10,
      totalCompletenessPct: 50,
      activeMeterCompletenessPct: 100,
      interpolatedSlotCount: 1,
      suspectSlotCount: 1,
      duplicateSlotCount: 0,
      windowMismatchCount: 0,
      boundaryPartialSlotCount: 0,
      outOfLifecycleSlotCount: 0,
      extraSlots: 0,
      notYetInstalledMeterCount: 0,
      faultyMeterCount: 1,
      calibrationDueMeterCount: 0,
      decommissionedMeterCount: 0,
      missingMeasurementPeriods: 0,
    },
    meters: [],
    billingTelemetryMismatches: [],
  },
};

vi.mock('../../src/features/water-intelligence/useWaterIntelligence.ts', () => ({
  useWaterIntelligence: () => ({
    overview: MOCK_OVERVIEW,
    loading: false,
    errorCode: null,
    errorMessage: null,
    refresh: vi.fn(),
    recompute: vi.fn(),
  }),
}));

function makeProfile(role: AuthenticatedUserDto['role']): AuthenticatedUserDto {
  return {
    id: 'u-1',
    email: 'test@tn.gov.in',
    fullName: 'Test User',
    role,
    status: 'APPROVED',
    departmentId: 'd-1',
    preferredLocale: 'en',
    permissions: [],
    scope: { districtIds: ['d-1'], zoneIds: ['z-1'], hasStatewideRead: false },
    approvedAt: '2026-11-01T00:00:00.000Z',
    lastLoginAt: '2026-11-01T00:00:00.000Z',
  };
}

describe('WaterIntelligenceView RBAC & disclaimers', () => {
  const t = getMessages('en');

  it('hides Recompute Balances for GOV_ADMIN and displays synthetic & overlap banners', () => {
    render(<WaterIntelligenceView profile={makeProfile('GOV_ADMIN')} locale="en" t={t} />);
    expect(screen.queryByRole('button', { name: t.waterIntelligence.recompute.button })).toBeNull();
    expect(screen.getByText(t.waterIntelligence.banners.synthetic)).toBeInTheDocument();
    expect(screen.getByText(t.waterIntelligence.banners.overlapExcluded)).toBeInTheDocument();
  });

  it('shows Recompute Balances for ENGINEER and surfaces negative residual alert on NRW tab', () => {
    render(<WaterIntelligenceView profile={makeProfile('ENGINEER')} locale="en" t={t} />);
    expect(screen.getByRole('button', { name: t.waterIntelligence.recompute.button })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.waterIntelligence.tabs.nrw }));
    expect(screen.getByText(t.waterIntelligence.nrw.negativeAlert)).toBeInTheDocument();
  });
});

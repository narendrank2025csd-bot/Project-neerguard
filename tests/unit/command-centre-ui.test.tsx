// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CommandCentreOverviewDto } from '../../shared/command-centre.ts';
import { CommandCentreKpis } from '../../src/features/command-centre/CommandCentreKpis.tsx';
import { DistrictComparisonTable } from '../../src/features/command-centre/DistrictComparisonTable.tsx';
import { OperationalStatusSummary } from '../../src/features/command-centre/OperationalStatusSummary.tsx';
import { getMessages } from '../../src/i18n/index.ts';

afterEach(() => {
  cleanup();
});

const SAMPLE_OVERVIEW: CommandCentreOverviewDto = {
  filters: {
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    districtId: null,
    dataOrigin: null,
  },
  scope: {
    hasStatewideRead: true,
    authorizedDistrictCount: 1,
    authorizedZoneCount: 2,
  },
  provenance: {
    originsPresent: ['SYNTHETIC_DEMO'],
    hasSyntheticData: true,
    dominantOrigin: 'SYNTHETIC_DEMO',
  },
  waterBalance: {
    calculationBasis: 'DERIVED_BALANCE',
    isMeasuredLeakage: false,
    unit: 'kL',
    snapshotCount: 2,
    zoneCountCovered: 2,
    sivInflowKl: 10000,
    sivExportKl: 0,
    sivKl: 10000,
    sivMld: 0.32,
    billedAuthorisedKl: 6500,
    unbilledAuthorisedKl: 500,
    authorisedConsumptionKl: 7000,
    nrwKl: 3500,
    nrwPct: 35,
    ufwKl: 3000,
    ufwPct: 30,
    apparentLossesEstKl: 800,
    estimatedResidualRealLossKl: 2200,
    estimatedResidualRealLossPct: 22,
    uncertaintyMarginKl: 300,
    avgDataCompletenessPct: 91,
    avgConfidenceScore: 80,
    confidenceBand: 'HIGH',
    hasOverAccountedAnomaly: false,
    residualNote: 'Derived balance only',
  },
  districtComparisons: [
    {
      districtId: 'd-1',
      code: 'TN-CHN',
      nameEn: 'Chennai',
      nameTa: 'சென்னை',
      zoneCount: 2,
      snapshotCount: 2,
      sivKl: 10000,
      nrwKl: 3500,
      nrwPct: 35,
      ufwKl: 3000,
      ufwPct: 30,
      apparentLossesEstKl: 800,
      estimatedResidualRealLossKl: 2200,
      dataCompletenessPct: 91,
      confidenceScore: 80,
      confidenceBand: 'HIGH',
      openAnomaliesCount: 2,
      confirmedLeakAnomaliesCount: 1,
      activeInspectionsCount: 3,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ],
  supplyTrends: [],
  anomalies: {
    total: 4,
    openCount: 2,
    suspectedCount: 2,
    confirmedLeakCount: 1,
    resolvedCount: 1,
    bySeverity: { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 },
    byStatus: { NEW: 2, CONFIRMED_LEAK: 1, RESOLVED: 1 },
  },
  inspections: {
    total: 5,
    activeCount: 3,
    pendingVerificationCount: 1,
    closedCount: 2,
    overdueCount: 1,
    byStatus: {},
  },
};

describe('Stage 6 Command Centre UI components', () => {
  it('renders CommandCentreKpis with explicit uncertainty and not-measured disclaimer', () => {
    const en = getMessages('en');
    render(<CommandCentreKpis overview={SAMPLE_OVERVIEW} loading={false} t={en} />);
    expect(screen.getByText(en.commandCentre.kpis.sivLabel)).toBeInTheDocument();
    expect(screen.getByText(en.commandCentre.kpis.nrwNote)).toBeInTheDocument();
    expect(screen.getByText(en.commandCentre.kpis.residualNotMeasured)).toBeInTheDocument();
    expect(screen.getByText('±300 kL')).toBeInTheDocument();
  });

  it('renders DistrictComparisonTable localized in Tamil with confidence badge', () => {
    const ta = getMessages('ta');
    render(
      <DistrictComparisonTable
        rows={SAMPLE_OVERVIEW.districtComparisons}
        loading={false}
        locale="ta"
        t={ta}
      />,
    );
    expect(screen.getByText('சென்னை')).toBeInTheDocument();
    expect(screen.getByText(ta.commandCentre.confidence.HIGH)).toBeInTheDocument();
  });

  it('renders OperationalStatusSummary separating suspected vs confirmed leaks', () => {
    const en = getMessages('en');
    render(
      <OperationalStatusSummary
        anomalies={SAMPLE_OVERVIEW.anomalies}
        inspections={SAMPLE_OVERVIEW.inspections}
        loading={false}
        t={en}
      />,
    );
    expect(screen.getByText(en.commandCentre.anomalies.suspected)).toBeInTheDocument();
    expect(screen.getByText(en.commandCentre.anomalies.confirmed)).toBeInTheDocument();
    expect(screen.getByText(en.commandCentre.inspections.pendingVerification)).toBeInTheDocument();
    expect(screen.getByText(en.commandCentre.inspections.overdue)).toBeInTheDocument();
  });

  it('renders em-dash placeholders instead of 0 when operational summaries are missing', () => {
    const en = getMessages('en');
    render(<OperationalStatusSummary anomalies={null} inspections={null} loading={false} t={en} />);
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(9);
  });

  it('renders em-dash placeholders instead of 0 for districts with zero snapshots', () => {
    const en = getMessages('en');
    render(
      <DistrictComparisonTable
        rows={[
          {
            ...SAMPLE_OVERVIEW.districtComparisons[0],
            snapshotCount: 0,
            sivKl: 0,
            nrwPct: null,
            ufwPct: null,
            estimatedResidualRealLossKl: 0,
            confidenceBand: 'INSUFFICIENT_DATA',
          },
        ]}
        loading={false}
        locale="en"
        t={en}
      />,
    );
    const dashes = screen.getAllByText('—');
    // SIV, NRW %, UFW %, Residual Est., Completeness
    expect(dashes.length).toBe(5);
  });
});

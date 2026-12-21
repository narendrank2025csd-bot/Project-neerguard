// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  LeakageCaseDossierDto,
  LeakageQueueItemDto,
} from '../../shared/leakage-intelligence.ts';
import type { LeakagePriorityFactors } from '../../shared/leakage-prioritisation.ts';
import { getMessages } from '../../src/i18n/index.ts';
import { AssessmentEditor } from '../../src/features/leakage-intelligence/AssessmentEditor.tsx';
import { ConflictReviewPanel } from '../../src/features/leakage-intelligence/ConflictReviewPanel.tsx';
import { LeakageCaseDrawer } from '../../src/features/leakage-intelligence/LeakageCaseDrawer.tsx';
import { LeakageOverviewPanel } from '../../src/features/leakage-intelligence/LeakageOverviewPanel.tsx';
import { LeakageQueuePanel } from '../../src/features/leakage-intelligence/LeakageQueuePanel.tsx';
import { DEFAULT_LEAKAGE_FILTERS } from '../../src/features/leakage-intelligence/useLeakageIntelligence.ts';

const SYNTH_PROVENANCE = {
  dataOrigin: 'SYNTHETIC_DEMO' as const,
  measurementBasis: 'SYNTHETIC_MODEL' as const,
  calculationBasis: 'MODEL_ESTIMATE' as const,
  qualityStatus: 'SIMULATED_DEMO' as const,
  originsPresent: ['SYNTHETIC_DEMO' as const],
  hasSyntheticData: true,
  syntheticWarning: 'Synthetic data notice',
};

function makeQueueRow(overrides: Partial<LeakageQueueItemDto> = {}): LeakageQueueItemDto {
  return {
    id: 'anom-1',
    zoneId: 'zone-1',
    zoneCode: 'DMA-CHE-01',
    zoneNameEn: 'Royapuram North',
    zoneNameTa: 'ராயபுரம் வடக்கு',
    districtId: 'dist-1',
    districtCode: 'TN-CHE',
    districtNameEn: 'Chennai',
    districtNameTa: 'சென்னை',
    meterId: null,
    meterCode: null,
    meterStatus: null,
    pipelineSegmentId: null,
    pipelineSegmentCode: null,
    anomalyType: 'NIGHT_FLOW_SPIKE',
    severity: 'HIGH',
    status: 'UNDER_REVIEW',
    isConfirmedLeak: false,
    priorityScore: 44,
    priorityBand: 'MEDIUM',
    priorityVersion: 'LI-PRIORITY-1.0.0',
    confidenceScore: 45,
    confidenceBand: 'LOW',
    estimatedExcessKl: 120,
    estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
    detectedAt: '2026-11-20T03:00:00.000Z',
    windowStart: '2026-11-18T19:30:00.000Z',
    windowEnd: '2026-11-20T03:00:00.000Z',
    observedValue: 18,
    baselineValue: 10,
    deviationScore: 80,
    unit: 'L/s',
    engineName: 'neerguard-wi-rules',
    engineVersion: 'WI-RULES-1.2.0',
    dataOrigin: 'SYNTHETIC_DEMO',
    rowVersion: 1,
    updatedAt: '2026-11-20T03:00:00.000Z',
    triagedAt: null,
    triageNotes: null,
    topCauseCategory: 'PHYSICAL_LEAKAGE',
    topCauseWeightPct: 60,
    activeInspectionStatus: null,
    activeInspectionCode: null,
    hasUnresolvedConflict: false,
    unresolvedConflictCount: 0,
    scheduleContextMissing: true,
    ...overrides,
  };
}

describe('Leakage Intelligence UI components', () => {
  it('displays MODEL_ESTIMATE excess separately from Stage 7 DERIVED_BALANCE residual loss', () => {
    const t = getMessages('en');
    render(
      <LeakageOverviewPanel
        locale="en"
        t={t}
        onOpenCase={vi.fn()}
        overview={{
          provenance: SYNTH_PROVENANCE,
          priorityVersion: 'LI-PRIORITY-1.0.0',
          modelEstimateDisclaimer: 'MODEL_ESTIMATE disclaimer',
          summary: {
            totalCases: 4,
            unconfirmedCases: 3,
            confirmedLeakCases: 1,
            escalatedCases: 1,
            unresolvedConflictCases: 1,
            byPriorityBand: { CRITICAL: 1, HIGH: 1, MEDIUM: 1, LOW: 1 },
            byStatus: {
              NEW: 1,
              UNDER_REVIEW: 1,
              ESCALATED_TO_INSPECTION: 1,
              CONFIRMED_LEAK: 1,
              METER_FAULT_SUSPECTED: 0,
              AUTHORIZED_UNMETERED: 0,
              FALSE_POSITIVE: 0,
              RESOLVED: 0,
            },
            byCauseCategory: { PHYSICAL_LEAKAGE: 3 },
            totalEstimatedExcessKl: 245.5,
            estimatedExcessBasis: 'MODEL_ESTIMATE',
            latestStage7ResidualRealLossKl: 120.25,
            stage7ResidualBasis: 'DERIVED_BALANCE',
          },
          zones: [],
          topPriorityCases: [],
        }}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.calculationBases.MODEL_ESTIMATE)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.calculationBases.DERIVED_BALANCE)).toBeTruthy();
    expect(screen.getByText(/245\.5 kL/)).toBeTruthy();
    expect(screen.getByText(/120\.25 kL/)).toBeTruthy();
  });

  it('shows locked state on AssessmentEditor after field verification and renders Tamil cause/method labels', () => {
    const t = getMessages('ta');
    render(
      <AssessmentEditor
        locked={true}
        canEdit={true}
        t={t}
        onSave={vi.fn()}
        assessments={[
          {
            id: 'a-1',
            anomalyId: 'anom-1',
            causeCategory: 'PHYSICAL_LEAKAGE',
            estimatedCauseWeightPct: 100,
            weightMethod: 'ENGINEER_OVERRIDE',
            calculationBasis: 'MODEL_ESTIMATE',
            evidenceSummary: 'Verified in field.',
            isFieldVerified: true,
            dataOrigin: 'SYNTHETIC_DEMO',
            createdAt: '2026-11-20T00:00:00.000Z',
          },
        ]}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.dossier.assessmentsLocked)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.causeCategories.PHYSICAL_LEAKAGE)).toBeTruthy();
    expect(screen.getByText(new RegExp(t.leakageIntelligence.weightMethods.ENGINEER_OVERRIDE))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.leakageIntelligence.actions.saveAssessments })).toBeNull();
  });

  it('renders conflict review panel in Tamil with localized cause, unresolved badge, clock skew warning, and engineer actions', () => {
    const t = getMessages('ta');
    render(
      <ConflictReviewPanel
        canEdit={true}
        t={t}
        onReaffirm={vi.fn()}
        onOverturn={vi.fn()}
        conflicts={{
          activeConfirmationAuditId: 'aud-1',
          activeConfirmationInspectionId: 'insp-1',
          activeConfirmationObservationId: 'obs-a',
          activeConfirmationOccurredAt: '2026-11-20T08:00:00.000Z',
          activeConflictKeys: ['cf-1'],
          resolvedConflictKeys: [],
          unresolvedConflictKeys: ['cf-1'],
          hasUnresolvedConflict: true,
          conflicts: [
            {
              conflictKey: 'cf-1',
              contestingObservationId: 'obs-b',
              observedCause: 'METER_INACCURACY',
              notes: 'Suspected meter drift.',
              serverReceivedAt: '2026-11-20T10:00:00.000Z',
              clientRecordedAt: '2026-11-18T01:00:00.000Z',
              clockSkewWarning: 'Device timestamp differs by >24h.',
              resolved: false,
              resolutionAction: null,
              resolutionAuditId: null,
              resolutionRationale: null,
              resolvedAt: null,
            },
          ],
        }}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.causeCategories.METER_INACCURACY)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.common.unresolved)).toBeTruthy();
    expect(screen.getByText(new RegExp(t.leakageIntelligence.common.unresolvedCount))).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.dossier.clockSkewNotice)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.leakageIntelligence.actions.reaffirm })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.leakageIntelligence.actions.overturn })).toBeTruthy();
  });

  it('renders queue and overview panels in Tamil without leaking raw English status/priority/basis enum codes', () => {
    const t = getMessages('ta');
    const caseRow = makeQueueRow();

    const { unmount } = render(
      <LeakageOverviewPanel
        locale="ta"
        t={t}
        onOpenCase={vi.fn()}
        overview={{
          provenance: SYNTH_PROVENANCE,
          priorityVersion: 'LI-PRIORITY-1.0.0',
          modelEstimateDisclaimer: 'disclaimer',
          summary: {
            totalCases: 1,
            unconfirmedCases: 1,
            confirmedLeakCases: 0,
            escalatedCases: 0,
            unresolvedConflictCases: 0,
            byPriorityBand: { CRITICAL: 0, HIGH: 0, MEDIUM: 1, LOW: 0 },
            byStatus: {
              NEW: 0,
              UNDER_REVIEW: 1,
              ESCALATED_TO_INSPECTION: 0,
              CONFIRMED_LEAK: 0,
              METER_FAULT_SUSPECTED: 0,
              AUTHORIZED_UNMETERED: 0,
              FALSE_POSITIVE: 0,
              RESOLVED: 0,
            },
            byCauseCategory: { PHYSICAL_LEAKAGE: 1 },
            totalEstimatedExcessKl: 120,
            estimatedExcessBasis: 'MODEL_ESTIMATE',
            latestStage7ResidualRealLossKl: 90,
            stage7ResidualBasis: 'DERIVED_BALANCE',
          },
          zones: [],
          topPriorityCases: [caseRow],
        }}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.calculationBases.MODEL_ESTIMATE)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.calculationBases.DERIVED_BALANCE)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.anomalyTypes.NIGHT_FLOW_SPIKE)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.anomalyStatuses.UNDER_REVIEW)).toBeTruthy();
    expect(screen.queryByText('UNDER_REVIEW')).toBeNull();
    expect(screen.queryByText('NIGHT_FLOW_SPIKE')).toBeNull();
    unmount();

    render(
      <LeakageQueuePanel
        locale="ta"
        t={t}
        filters={DEFAULT_LEAKAGE_FILTERS}
        zones={[
          {
            zoneId: 'zone-1',
            zoneCode: 'DMA-CHE-01',
            zoneNameEn: 'Royapuram North',
            zoneNameTa: 'ராயபுரம் வடக்கு',
            districtId: 'dist-1',
            districtCode: 'TN-CHE',
            districtNameEn: 'Chennai',
            districtNameTa: 'சென்னை',
          },
        ]}
        queue={{
          provenance: SYNTH_PROVENANCE,
          items: [caseRow],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        }}
        onChangeFilters={vi.fn()}
        onResetFilters={vi.fn()}
        onOpenCase={vi.fn()}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.common.zoneLevel)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.common.prev)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.common.next)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.anomalyStatuses.UNDER_REVIEW)).toBeTruthy();
  });

  it('renders Tamil cap descriptions inside LeakageCaseDrawer', () => {
    const t = getMessages('ta');
    const priorityFactors: LeakagePriorityFactors = {
      version: 'LI-PRIORITY-1.0.0',
      sAnomaly: 20,
      sLoss: 15,
      sBalance: 10,
      sAsset: 5,
      sPersistence: 4,
      subtotal: 54,
      pUncertaintyRaw: 10,
      pUncertainty: 10,
      uncappedPriorityScore: 44,
      priorityScore: 44,
      priorityBand: 'MEDIUM',
      priorityCapApplied: 'SCHEDULE_CONTEXT_MISSING_CAP_44',
      confidenceDeductions: 25,
      confidenceCorrBonus: 0,
      uncappedConfidenceScore: 75,
      confidenceScore: 45,
      confidenceBand: 'LOW',
      confidenceCapApplied: 'HARD_CAP_45_SCHEDULE_MISSING',
      flags: ['SCHEDULE_CONTEXT_MISSING'],
      details: {
        anomalyBase: 14,
        anomalyStatPts: 6,
        anomalyCorrPts: 0,
        lossMethod: 'ZONE_SIV_RATIO',
        assetCondPts: 2,
        assetAgePts: 2,
        assetMatPts: 1,
        persistenceRepeatPts: 0,
        persistenceAgePts: 4,
        uniqueCorroborations: [],
      },
    };

    const dossier: LeakageCaseDossierDto = {
      provenance: SYNTH_PROVENANCE,
      caseItem: makeQueueRow({ anomalyType: 'DEMAND_PATTERN_SHIFT', severity: 'MEDIUM' }),
      explanationFactors: {},
      priorityFactors,
      balanceContext: {
        snapshotId: null,
        status: 'MISSING',
        periodStart: null,
        periodEnd: null,
        sivKl: null,
        sivMld: null,
        nrwPct: null,
        estimatedResidualRealLossKl: null,
        uncertaintyMarginKl: null,
        dataCompletenessPct: null,
        calculationBasis: 'DERIVED_BALANCE',
        dataOrigin: null,
      },
      assetContext: {
        pipelineSegmentId: null,
        segmentCode: null,
        material: null,
        diameterMm: null,
        lengthM: null,
        installedYear: null,
        conditionScore: null,
        meterId: null,
        meterCode: null,
        meterStatus: null,
        lastCalibratedAt: null,
      },
      assessments: [],
      assessmentsLocked: false,
      linkedInspections: [],
      activeInspection: null,
      conflicts: {
        activeConfirmationAuditId: null,
        activeConfirmationInspectionId: null,
        activeConfirmationObservationId: null,
        activeConfirmationOccurredAt: null,
        activeConflictKeys: [],
        resolvedConflictKeys: [],
        unresolvedConflictKeys: [],
        hasUnresolvedConflict: false,
        conflicts: [],
      },
      auditTimeline: [],
      allowedTransitions: ['ESCALATED_TO_INSPECTION'],
    };

    render(
      <LeakageCaseDrawer
        open={true}
        loading={false}
        canTriage={false}
        canEscalate={false}
        locale="ta"
        t={t}
        dossier={dossier}
        onOpenChange={vi.fn()}
        onTriage={vi.fn()}
        onEscalate={vi.fn()}
        onSaveAssessments={vi.fn()}
        onReaffirm={vi.fn()}
        onOverturn={vi.fn()}
      />,
    );

    expect(screen.getByText(t.leakageIntelligence.caps.SCHEDULE_CONTEXT_MISSING_CAP_44)).toBeTruthy();
    expect(screen.getByText(t.leakageIntelligence.caps.HARD_CAP_45_SCHEDULE_MISSING)).toBeTruthy();
  });
});

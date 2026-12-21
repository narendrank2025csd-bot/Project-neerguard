import {
  ANOMALY_STATUSES,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type DataOrigin,
  type LossCauseCategory,
  type SeverityLevel,
} from '../../shared/enums.ts';
import {
  ACTIVE_INSPECTION_EXCLUDED_STATUSES,
  CONFIRMED_LEAK_INSPECTION_STATUSES,
  LEAKAGE_AUDIT_ACTIONS,
  RELEASED_INSPECTION_STATUSES,
  compareObservationOrder,
  hasClientClockSkew,
  reconstructPostConfirmationConflicts,
  type CauseAssessmentDto,
  type CauseWeightMethod,
  type EscalateCaseRequest,
  type IngestSignalsRequest,
  type IngestSignalsResponseDto,
  type LeakageCaseDossierDto,
  type LeakageFilterQuery,
  type LeakageOverviewDto,
  type LeakageQueueItemDto,
  type LeakageQueueResponseDto,
  type LinkedInspectionSummaryDto,
  type OverturnConfirmationRequest,
  type ReaffirmConfirmationRequest,
  type RecomputePriorityRequest,
  type RecomputePriorityResponseDto,
  type ReconcileConflictsRequest,
  type ReconcileConflictsResponseDto,
  type TriageCaseRequest,
  type UpdateAssessmentsRequest,
} from '../../shared/leakage-intelligence.ts';
import {
  LEAKAGE_PRIORITY_VERSION,
  buildInitialCauseWeights,
  computeLeakagePriority,
  type LeakagePriorityFactors,
} from '../../shared/leakage-prioritisation.ts';
import { canAccessZone, type AccessScope } from '../../shared/permissions.ts';
import {
  deriveProvenanceView,
  type WaterIntelligenceQuery,
} from '../../shared/water-intelligence.ts';
import { ANOMALY_TRANSITIONS, checkTransition } from '../../shared/workflows.ts';
import type {
  LeakageDataset,
  LeakageIntelligenceStore,
  StoredAnomalyRecord,
  StoredAssessmentRecord,
  StoredAuditRecord,
  StoredBalanceContextRecord,
  StoredInspectionRecord,
} from '../db/repositories/leakage-intelligence.repository.ts';
import { AppError } from '../middleware/error-handler.ts';
import type { WaterIntelligenceService } from './water-intelligence.service.ts';

const SEVERITY_RANK: Readonly<Record<SeverityLevel, number>> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function readStringArray(obj: Record<string, unknown>, key: string): string[] {
  const val = obj[key];
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
}

function readNumberOrNull(obj: Record<string, unknown>, key: string): number | null {
  const val = obj[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function readWeightMethod(explanation: Record<string, unknown>): CauseWeightMethod {
  return explanation.weightMethod === 'ENGINEER_OVERRIDE'
    ? 'ENGINEER_OVERRIDE'
    : 'HEURISTIC_RULE_V1';
}

function daysBetweenInclusive(startIso: string, endIso: string): number {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.max(1, (e - s) / 86_400_000);
}

function pickCanonicalBalanceSnapshot(
  snapshots: readonly StoredBalanceContextRecord[],
  zoneId: string,
  dataOrigin: DataOrigin,
  windowEndIso: string,
): StoredBalanceContextRecord | null {
  const sameOrigin = snapshots.filter(
    (s) => s.zoneId === zoneId && s.dataOrigin === dataOrigin,
  );
  if (sameOrigin.length === 0) return null;
  const endDate = windowEndIso.slice(0, 10);
  const covering = sameOrigin
    .filter((s) => s.periodStart <= endDate && s.periodEnd >= endDate)
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  if (covering.length > 0) return covering[0];
  return [...sameOrigin].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0] ?? null;
}

function extractPriorityFactors(anomaly: StoredAnomalyRecord): LeakagePriorityFactors | null {
  const raw = anomaly.priorityFactorsJson;
  if (!raw || typeof raw !== 'object' || typeof raw.priorityScore !== 'number') {
    return null;
  }
  return raw as unknown as LeakagePriorityFactors;
}

function toLinkedInspectionSummary(i: StoredInspectionRecord): LinkedInspectionSummaryDto {
  const isActive = !ACTIVE_INSPECTION_EXCLUDED_STATUSES.includes(i.status);
  const orderedObs = [...i.observations].sort((a, b) =>
    compareObservationOrder(
      { id: b.id, serverReceivedAt: b.serverReceivedAt },
      { id: a.id, serverReceivedAt: a.serverReceivedAt },
    ),
  );
  return {
    id: i.id,
    workOrderCode: i.workOrderCode,
    status: i.status,
    priority: i.priority,
    title: i.title,
    description: i.description,
    assignedTo: i.assignedTo,
    dueAt: i.dueAt,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
    isActive,
    observations: orderedObs.map((o) => {
      const skew = hasClientClockSkew(o.serverReceivedAt, o.clientRecordedAt);
      return {
        id: o.id,
        observedCause: o.observedCause,
        estimatedLeakLps: o.estimatedLeakLps,
        meterConditionNote: i.observationMeta.get(o.id)?.meterConditionNote ?? null,
        notes: o.notes,
        serverReceivedAt: o.serverReceivedAt,
        clientRecordedAt: o.clientRecordedAt,
        clockSkewWarning: skew.skewed ? skew.reason : null,
        syncSource: o.syncSource,
      };
    }),
    repairs: i.repairs,
    verifications: i.verifications,
  };
}

function toCauseAssessmentDto(
  a: StoredAssessmentRecord,
  weightMethod: CauseWeightMethod,
): CauseAssessmentDto {
  return {
    id: a.id,
    anomalyId: a.anomalyId,
    causeCategory: a.causeCategory,
    estimatedCauseWeightPct: a.probabilityPct,
    weightMethod,
    calculationBasis: a.calculationBasis,
    evidenceSummary: a.evidenceSummary,
    isFieldVerified: a.isFieldVerified,
    dataOrigin: a.dataOrigin,
    createdAt: a.createdAt,
  };
}

function buildQueueItem(params: {
  anomaly: StoredAnomalyRecord;
  assessments: readonly StoredAssessmentRecord[];
  inspections: readonly StoredInspectionRecord[];
  audits: readonly StoredAuditRecord[];
}): LeakageQueueItemDto {
  const { anomaly, assessments, inspections, audits } = params;
  const topAssessment = [...assessments].sort((a, b) => b.probabilityPct - a.probabilityPct)[0];
  const activeInsp = inspections.find((i) => !ACTIVE_INSPECTION_EXCLUDED_STATUSES.includes(i.status));
  const allObs = inspections.flatMap((i) => i.observations);
  const conflictState = reconstructPostConfirmationConflicts({
    anomalyId: anomaly.id,
    audits,
    observations: allObs,
  });
  const pf = extractPriorityFactors(anomaly);
  const scheduleContextMissing =
    anomaly.explanationFactorsJson.scheduleContextMissing === true ||
    pf?.flags.includes('SCHEDULE_CONTEXT_MISSING') === true;

  return {
    id: anomaly.id,
    zoneId: anomaly.zoneId,
    zoneCode: anomaly.zoneCode,
    zoneNameEn: anomaly.zoneNameEn,
    zoneNameTa: anomaly.zoneNameTa,
    districtId: anomaly.districtId,
    districtCode: anomaly.districtCode,
    districtNameEn: anomaly.districtNameEn,
    districtNameTa: anomaly.districtNameTa,
    meterId: anomaly.meterId,
    meterCode: anomaly.meterCode,
    meterStatus: anomaly.meterStatus,
    pipelineSegmentId: anomaly.pipelineSegmentId,
    pipelineSegmentCode: anomaly.pipelineSegmentCode,
    anomalyType: anomaly.anomalyType,
    severity: anomaly.severity,
    status: anomaly.status,
    isConfirmedLeak: anomaly.status === 'CONFIRMED_LEAK',
    priorityScore: anomaly.priorityScore ?? pf?.priorityScore ?? null,
    priorityBand: anomaly.priorityBand ?? pf?.priorityBand ?? null,
    priorityVersion: anomaly.priorityVersion ?? pf?.version ?? null,
    confidenceScore: pf?.confidenceScore ?? readNumberOrNull(anomaly.explanationFactorsJson, 'confidenceScore'),
    confidenceBand: pf?.confidenceBand ?? null,
    estimatedExcessKl: anomaly.estimatedExcessKl,
    estimatedExcessCalculationBasis: anomaly.calculationBasis,
    detectedAt: anomaly.detectedAt,
    windowStart: anomaly.windowStart,
    windowEnd: anomaly.windowEnd,
    observedValue: anomaly.observedValue,
    baselineValue: anomaly.baselineValue,
    deviationScore: anomaly.deviationScore,
    unit: anomaly.unit,
    engineName: anomaly.engineName,
    engineVersion: anomaly.engineVersion,
    dataOrigin: anomaly.dataOrigin,
    rowVersion: anomaly.rowVersion,
    updatedAt: anomaly.updatedAt,
    triagedAt: anomaly.triagedAt,
    triageNotes: anomaly.triageNotes,
    topCauseCategory: topAssessment?.causeCategory ?? null,
    topCauseWeightPct: topAssessment?.probabilityPct ?? null,
    activeInspectionStatus: activeInsp?.status ?? null,
    activeInspectionCode: activeInsp?.workOrderCode ?? null,
    hasUnresolvedConflict: conflictState.hasUnresolvedConflict,
    unresolvedConflictCount: conflictState.unresolvedConflictKeys.length,
    scheduleContextMissing,
  };
}

function applyQueueFilters(
  items: LeakageQueueItemDto[],
  query: Partial<LeakageFilterQuery>,
): LeakageQueueItemDto[] {
  let result = items;

  if (query.startDate) {
    result = result.filter((i) => i.windowEnd.slice(0, 10) >= query.startDate!);
  }
  if (query.endDate) {
    result = result.filter((i) => i.windowStart.slice(0, 10) <= query.endDate!);
  }
  if (query.districtId) {
    result = result.filter((i) => i.districtId === query.districtId);
  }
  if (query.zoneId) {
    result = result.filter((i) => i.zoneId === query.zoneId);
  }
  if (query.dataOrigin) {
    result = result.filter((i) => i.dataOrigin === query.dataOrigin);
  }
  if (query.status) {
    result = result.filter((i) => i.status === query.status);
  }
  if (query.severity) {
    result = result.filter((i) => i.severity === query.severity);
  }
  if (query.priorityBand) {
    result = result.filter((i) => i.priorityBand === query.priorityBand);
  }
  if (query.anomalyType) {
    result = result.filter((i) => i.anomalyType === query.anomalyType);
  }
  if (query.confirmedOnly) {
    result = result.filter((i) => i.isConfirmedLeak);
  }
  if (query.hasConflictOnly) {
    result = result.filter((i) => i.hasUnresolvedConflict);
  }
  if (query.search && query.search.trim().length > 0) {
    const term = query.search.trim().toLowerCase();
    result = result.filter(
      (i) =>
        i.zoneCode.toLowerCase().includes(term) ||
        i.zoneNameEn.toLowerCase().includes(term) ||
        (i.meterCode?.toLowerCase().includes(term) ?? false) ||
        (i.pipelineSegmentCode?.toLowerCase().includes(term) ?? false) ||
        (i.activeInspectionCode?.toLowerCase().includes(term) ?? false) ||
        i.anomalyType.toLowerCase().includes(term),
    );
  }

  return result;
}

function buildDatasetQueueItems(dataset: LeakageDataset): LeakageQueueItemDto[] {
  const assessmentsByAnomaly = new Map<string, StoredAssessmentRecord[]>();
  for (const a of dataset.assessments) {
    const list = assessmentsByAnomaly.get(a.anomalyId) ?? [];
    list.push(a);
    assessmentsByAnomaly.set(a.anomalyId, list);
  }

  const inspectionsByAnomaly = new Map<string, StoredInspectionRecord[]>();
  for (const i of dataset.inspections) {
    const list = inspectionsByAnomaly.get(i.anomalyId) ?? [];
    list.push(i);
    inspectionsByAnomaly.set(i.anomalyId, list);
  }

  const auditsByAnomaly = new Map<string, StoredAuditRecord[]>();
  for (const a of dataset.audits) {
    if (!a.resourceId) continue;
    const list = auditsByAnomaly.get(a.resourceId) ?? [];
    list.push(a);
    auditsByAnomaly.set(a.resourceId, list);
  }

  return dataset.anomalies.map((anomaly) =>
    buildQueueItem({
      anomaly,
      assessments: assessmentsByAnomaly.get(anomaly.id) ?? [],
      inspections: inspectionsByAnomaly.get(anomaly.id) ?? [],
      audits: auditsByAnomaly.get(anomaly.id) ?? [],
    }),
  );
}

function sortQueueItems(
  items: LeakageQueueItemDto[],
  sortBy: LeakageFilterQuery['sortBy'],
  sortOrder: LeakageFilterQuery['sortOrder'],
): LeakageQueueItemDto[] {
  const dir = sortOrder === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'priorityScore') {
      cmp = (a.priorityScore ?? -1) - (b.priorityScore ?? -1);
    } else if (sortBy === 'detectedAt') {
      cmp = Date.parse(a.detectedAt) - Date.parse(b.detectedAt);
    } else if (sortBy === 'estimatedExcessKl') {
      cmp = (a.estimatedExcessKl ?? -1) - (b.estimatedExcessKl ?? -1);
    } else if (sortBy === 'severity') {
      cmp = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    }
    if (cmp !== 0) return cmp * dir;
    return Date.parse(a.detectedAt) - Date.parse(b.detectedAt);
  });
}

function computePriorityForStoredAnomaly(
  anomaly: StoredAnomalyRecord,
  allAnomalies: readonly StoredAnomalyRecord[],
  snapshots: readonly StoredBalanceContextRecord[],
  nowMs = Date.now(),
): LeakagePriorityFactors {
  const snapshot = pickCanonicalBalanceSnapshot(
    snapshots,
    anomaly.zoneId,
    anomaly.dataOrigin,
    anomaly.windowEnd,
  );
  const windowEndMs = Date.parse(anomaly.windowEnd);
  // Repeat identity: group by meterId when present, else by pipelineSegmentId when present.
  // Never group unrelated null-meter / null-pipeline anomalies together.
  const repeatCount30d =
    anomaly.meterId !== null
      ? allAnomalies.filter((other) => {
          if (other.id === anomaly.id || other.zoneId !== anomaly.zoneId) return false;
          if (other.meterId !== anomaly.meterId) return false;
          const diff = windowEndMs - Date.parse(other.windowEnd);
          return diff >= 0 && diff <= 30 * 86_400_000;
        }).length
      : anomaly.pipelineSegmentId !== null
        ? allAnomalies.filter((other) => {
            if (other.id === anomaly.id || other.zoneId !== anomaly.zoneId) return false;
            if (other.meterId !== null || other.pipelineSegmentId !== anomaly.pipelineSegmentId) {
              return false;
            }
            const diff = windowEndMs - Date.parse(other.windowEnd);
            return diff >= 0 && diff <= 30 * 86_400_000;
          }).length
        : 0;

  const caseAgeDays = Math.max(0, (nowMs - Date.parse(anomaly.detectedAt)) / 86_400_000);
  const zScore = readNumberOrNull(anomaly.explanationFactorsJson, 'zScore');
  const deltaPct = readNumberOrNull(anomaly.explanationFactorsJson, 'deltaPct') ?? anomaly.deviationScore;
  const corroboratedSignals = readStringArray(anomaly.explanationFactorsJson, 'corroboratedSignals');
  const scheduleContextMissing = anomaly.explanationFactorsJson.scheduleContextMissing === true;
  const sensorCalibrationWarning = anomaly.explanationFactorsJson.sensorCalibrationWarning === true;

  return computeLeakagePriority({
    severity: anomaly.severity,
    zScore,
    deltaPct,
    corroboratedSignals,
    estimatedExcessKl: anomaly.estimatedExcessKl,
    windowDays: daysBetweenInclusive(anomaly.windowStart, anomaly.windowEnd),
    zoneSivMld: snapshot?.sivMld ?? null,
    balanceStatus: snapshot?.status ?? 'MISSING',
    estimatedResidualRealLossKl: snapshot?.estimatedResidualRealLossKl ?? null,
    uncertaintyMarginKl: snapshot?.uncertaintyMarginKl ?? null,
    hasPipeContext: anomaly.pipelineSegmentId !== null,
    pipeConditionScore: anomaly.pipeConditionScore,
    pipeInstalledYear: anomaly.pipeInstalledYear,
    pipeMaterial: anomaly.pipeMaterial,
    referenceYear: new Date(nowMs).getUTCFullYear(),
    repeatCount30d,
    caseAgeDays,
    status: anomaly.status,
    meterStatus: anomaly.meterStatus,
    sensorCalibrationWarning,
    dataCompletenessPct: snapshot?.dataCompletenessPct ?? null,
    scheduleContextMissing,
  });
}

export function createUnconfiguredLeakageIntelligenceStore(): LeakageIntelligenceStore {
  const notConfigured = () => {
    throw new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Database is not configured. Leakage Intelligence requires PostgreSQL.',
    );
  };
  return {
    isConfigured: false,
    async loadDataset() {
      return notConfigured();
    },
    async findAnomalyById() {
      return notConfigured();
    },
    async resolveProvenanceBatchIdForOrigin() {
      return notConfigured();
    },
    async ingestSignals() {
      return notConfigured();
    },
    async withTransaction() {
      return notConfigured();
    },
    async appendAudit() {
      return notConfigured();
    },
  };
}

export class LeakageIntelligenceService {
  private readonly store: LeakageIntelligenceStore;
  private readonly waterIntelligenceService?: WaterIntelligenceService;

  constructor(
    store: LeakageIntelligenceStore,
    waterIntelligenceService?: WaterIntelligenceService,
  ) {
    this.store = store;
    this.waterIntelligenceService = waterIntelligenceService;
  }

  async getOverview(
    scope: AccessScope,
    query: Partial<LeakageFilterQuery>,
  ): Promise<LeakageOverviewDto> {
    const dataset = await this.store.loadDataset(scope, {
      zoneId: query.zoneId,
      districtId: query.districtId,
      dataOrigin: query.dataOrigin,
    });

    const filtered = applyQueueFilters(buildDatasetQueueItems(dataset), query);
    const origins = filtered.map((i) => i.dataOrigin);
    const provenance = deriveProvenanceView({
      origins,
      calculationBasis: 'MODEL_ESTIMATE',
    });

    const byPriorityBand: Record<SeverityLevel, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };
    const byStatus: Record<AnomalyStatus, number> = Object.fromEntries(
      ANOMALY_STATUSES.map((s) => [s, 0]),
    ) as Record<AnomalyStatus, number>;
    const byCauseCategory: Partial<Record<LossCauseCategory, number>> = {};

    let confirmedLeakCases = 0;
    let escalatedCases = 0;
    let unresolvedConflictCases = 0;
    let totalEstimatedExcessKl = 0;

    for (const item of filtered) {
      byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
      const band = item.priorityBand ?? item.severity;
      byPriorityBand[band] = (byPriorityBand[band] ?? 0) + 1;
      if (item.isConfirmedLeak) confirmedLeakCases += 1;
      if (item.status === 'ESCALATED_TO_INSPECTION') escalatedCases += 1;
      if (item.hasUnresolvedConflict) unresolvedConflictCases += 1;
      if (item.estimatedExcessKl !== null && item.estimatedExcessKl > 0) {
        totalEstimatedExcessKl += item.estimatedExcessKl;
      }
      if (item.topCauseCategory) {
        byCauseCategory[item.topCauseCategory] = (byCauseCategory[item.topCauseCategory] ?? 0) + 1;
      }
    }

    // Latest Stage 7 canonical residual loss strictly separated (never summed with MODEL_ESTIMATE excess)
    const relevantSnapshots = dataset.balanceSnapshots.filter((s) =>
      query.dataOrigin ? s.dataOrigin === query.dataOrigin : true,
    );
    const latestByZone = new Map<string, StoredBalanceContextRecord>();
    for (const snap of relevantSnapshots) {
      const existing = latestByZone.get(snap.zoneId);
      if (!existing || snap.periodEnd > existing.periodEnd) {
        latestByZone.set(snap.zoneId, snap);
      }
    }
    const latestStage7ResidualRealLossKl =
      latestByZone.size > 0
        ? Math.round(
            [...latestByZone.values()].reduce((acc, s) => acc + s.estimatedResidualRealLossKl, 0) *
              100,
          ) / 100
        : null;

    const topPriorityCases = sortQueueItems(filtered, 'priorityScore', 'desc').slice(0, 6);

    return {
      provenance,
      priorityVersion: LEAKAGE_PRIORITY_VERSION,
      modelEstimateDisclaimer:
        'Estimated excess volumes are MODEL_ESTIMATE values from anomaly rules and must never be summed with Stage 7 DERIVED_BALANCE residual real loss. Unconfirmed signals are suspected anomalies only.',
      summary: {
        totalCases: filtered.length,
        unconfirmedCases: filtered.length - confirmedLeakCases,
        confirmedLeakCases,
        escalatedCases,
        unresolvedConflictCases,
        byPriorityBand,
        byStatus,
        byCauseCategory,
        totalEstimatedExcessKl: Math.round(totalEstimatedExcessKl * 100) / 100,
        estimatedExcessBasis: 'MODEL_ESTIMATE',
        latestStage7ResidualRealLossKl,
        stage7ResidualBasis: 'DERIVED_BALANCE',
      },
      zones: dataset.zones.map((z) => ({
        zoneId: z.id,
        zoneCode: z.code,
        zoneNameEn: z.nameEn,
        zoneNameTa: z.nameTa,
        districtId: z.districtId,
        districtCode: z.districtCode,
        districtNameEn: z.districtNameEn,
        districtNameTa: z.districtNameTa,
      })),
      topPriorityCases,
    };
  }

  async getCases(
    scope: AccessScope,
    query: LeakageFilterQuery,
  ): Promise<LeakageQueueResponseDto> {
    const dataset = await this.store.loadDataset(scope, {
      zoneId: query.zoneId,
      districtId: query.districtId,
      dataOrigin: query.dataOrigin,
    });

    const filtered = applyQueueFilters(buildDatasetQueueItems(dataset), query);
    const sorted = sortQueueItems(filtered, query.sortBy, query.sortOrder);
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const offset = (query.page - 1) * query.pageSize;
    const pageItems = sorted.slice(offset, offset + query.pageSize);

    return {
      provenance: deriveProvenanceView({
        origins: pageItems.map((i) => i.dataOrigin),
        calculationBasis: 'MODEL_ESTIMATE',
      }),
      items: pageItems,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages,
      },
    };
  }

  async getCaseDossier(
    scope: AccessScope,
    anomalyId: string,
    actorRole: 'ENGINEER' | 'GOV_ADMIN',
  ): Promise<LeakageCaseDossierDto> {
    const bundle = await this.store.findAnomalyById(scope, anomalyId);
    if (!bundle) {
      throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
    }

    const { anomaly, assessments, inspections, balanceSnapshots, audits } = bundle;
    const weightMethod = readWeightMethod(anomaly.explanationFactorsJson);
    const caseItem = buildQueueItem({ anomaly, assessments, inspections, audits });
    const priorityFactors = extractPriorityFactors(anomaly);
    const snapshot = pickCanonicalBalanceSnapshot(
      balanceSnapshots,
      anomaly.zoneId,
      anomaly.dataOrigin,
      anomaly.windowEnd,
    );
    const linkedInspections = inspections.map(toLinkedInspectionSummary);
    const activeInspection = linkedInspections.find((i) => i.isActive) ?? null;
    const allObs = inspections.flatMap((i) => i.observations);
    const conflicts = reconstructPostConfirmationConflicts({
      anomalyId: anomaly.id,
      audits,
      observations: allObs,
    });

    const allowedTransitions =
      actorRole === 'ENGINEER'
        ? ANOMALY_TRANSITIONS.filter((r) => r.from === anomaly.status && r.allowedRoles.includes('ENGINEER')).map(
            (r) => r.to,
          )
        : [];

    return {
      provenance: deriveProvenanceView({
        origins: [anomaly.dataOrigin],
        calculationBasis: anomaly.calculationBasis,
      }),
      caseItem,
      explanationFactors: anomaly.explanationFactorsJson,
      priorityFactors,
      balanceContext: {
        snapshotId: snapshot?.snapshotId ?? null,
        status: snapshot?.status ?? 'MISSING',
        periodStart: snapshot?.periodStart ?? null,
        periodEnd: snapshot?.periodEnd ?? null,
        sivKl: snapshot?.sivKl ?? null,
        sivMld: snapshot?.sivMld ?? null,
        nrwPct: snapshot?.nrwPct ?? null,
        estimatedResidualRealLossKl: snapshot?.estimatedResidualRealLossKl ?? null,
        uncertaintyMarginKl: snapshot?.uncertaintyMarginKl ?? null,
        dataCompletenessPct: snapshot?.dataCompletenessPct ?? null,
        calculationBasis: 'DERIVED_BALANCE',
        dataOrigin: snapshot?.dataOrigin ?? null,
      },
      assetContext: {
        pipelineSegmentId: anomaly.pipelineSegmentId,
        segmentCode: anomaly.pipelineSegmentCode,
        material: anomaly.pipeMaterial,
        diameterMm: anomaly.pipeDiameterMm,
        lengthM: anomaly.pipeLengthM,
        installedYear: anomaly.pipeInstalledYear,
        conditionScore: anomaly.pipeConditionScore,
        meterId: anomaly.meterId,
        meterCode: anomaly.meterCode,
        meterStatus: anomaly.meterStatus,
        lastCalibratedAt: anomaly.meterLastCalibratedAt,
      },
      assessments: assessments.map((a) => toCauseAssessmentDto(a, weightMethod)),
      assessmentsLocked: assessments.some((a) => a.isFieldVerified),
      linkedInspections,
      activeInspection,
      conflicts,
      auditTimeline: audits.map((a) => ({
        id: a.id,
        action: a.action,
        actorRoleSnapshot: a.actorRoleSnapshot,
        outcome: a.outcome,
        occurredAt: a.occurredAt,
        metadataJson: a.metadataJson,
      })),
      allowedTransitions,
    };
  }

  async ingestSignals(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: string;
    requestId: string | null;
    ipAddress: string | null;
    input: IngestSignalsRequest;
  }): Promise<IngestSignalsResponseDto> {
    if (!this.waterIntelligenceService) {
      throw new AppError(
        503,
        'ANALYTICS_ENGINE_UNAVAILABLE',
        'Water Intelligence signal engine is unavailable.',
      );
    }

    const { scope, input } = params;
    const dataset = await this.store.loadDataset(scope);
    const zoneById = new Map(dataset.zones.map((z) => [z.id, z]));

    for (const zId of input.zoneIds) {
      const zone = zoneById.get(zId);
      if (!zone || !canAccessZone(scope, zone.id, zone.districtId)) {
        await this.store.appendAudit({
          actorUserId: params.actorUserId,
          actorRoleSnapshot: params.actorRoleSnapshot,
          action: LEAKAGE_AUDIT_ACTIONS.ACCESS_DENIED,
          resourceType: 'distribution_zones',
          resourceId: zId,
          outcome: 'DENY',
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          metadataJson: { operation: 'INGEST_SIGNALS' },
        });
        throw new AppError(
          403,
          'ZONE_ACCESS_DENIED',
          'You are not authorised to ingest leakage signals for one or more requested zones.',
        );
      }
    }

    const warnings: { zoneCode: string; meterCode: string | null; code: string; message: string }[] = [];
    const candidates: Parameters<LeakageIntelligenceStore['ingestSignals']>[1][number][] = [];
    let evaluatedCount = 0;
    let excludedFlowDecreaseCount = 0;

    for (const zId of [...input.zoneIds].sort()) {
      const wiQuery: WaterIntelligenceQuery = {
        zoneId: zId,
        startDate: input.periodStart,
        endDate: input.periodEnd,
      };
      const anomalyRes = await this.waterIntelligenceService.getAnomalies(scope, wiQuery);
      warnings.push(...anomalyRes.contextWarnings);

      const batchIdByOrigin = new Map<DataOrigin, string | null>();

      for (const sig of anomalyRes.evaluatedSignals) {
        evaluatedCount += 1;
        // FLOW_DECREASE and any non-enum rule signals are strictly excluded from persistence
        if (sig.ruleType === 'FLOW_DECREASE' || sig.persistedAnomalyType === null) {
          excludedFlowDecreaseCount += 1;
          continue;
        }

        let batchId = batchIdByOrigin.get(sig.dataOrigin);
        if (batchId === undefined) {
          batchId = await this.store.resolveProvenanceBatchIdForOrigin(sig.zoneId, sig.dataOrigin);
          batchIdByOrigin.set(sig.dataOrigin, batchId);
        }
        if (!batchId) {
          warnings.push({
            zoneCode: sig.zoneCode,
            meterCode: sig.meterCode,
            code: 'PROVENANCE_BATCH_NOT_FOUND',
            message: `No provenance batch matches data origin ${sig.dataOrigin} for zone ${sig.zoneCode}; signal skipped to preserve provenance integrity.`,
          });
          continue;
        }

        const snapshot = pickCanonicalBalanceSnapshot(
          dataset.balanceSnapshots,
          sig.zoneId,
          sig.dataOrigin,
          sig.observationWindowEnd,
        );
        const scheduleContextMissing = sig.diagnosticNotes.some((n) =>
          n.toLowerCase().includes('schedule-context') || n.toLowerCase().includes('schedule context'),
        );

        const priorityFactors = computeLeakagePriority({
          severity: sig.severity,
          zScore: sig.zScore,
          deltaPct: sig.deltaPct,
          corroboratedSignals: sig.corroboratedSignals,
          estimatedExcessKl: null,
          windowDays: daysBetweenInclusive(sig.observationWindowStart, sig.observationWindowEnd),
          zoneSivMld: snapshot?.sivMld ?? null,
          balanceStatus: snapshot?.status ?? 'MISSING',
          estimatedResidualRealLossKl: snapshot?.estimatedResidualRealLossKl ?? null,
          uncertaintyMarginKl: snapshot?.uncertaintyMarginKl ?? null,
          hasPipeContext: false,
          repeatCount30d: 0,
          caseAgeDays: 0,
          status: 'NEW',
          meterStatus: sig.sensorCalibrationWarning ? 'CALIBRATION_DUE' : 'ACTIVE',
          sensorCalibrationWarning: sig.sensorCalibrationWarning,
          dataCompletenessPct: snapshot?.dataCompletenessPct ?? null,
          scheduleContextMissing,
        });

        candidates.push({
          zoneId: sig.zoneId,
          pipelineSegmentId: null,
          meterId: sig.meterId,
          dedupKey: sig.dedupKey,
          anomalyType: sig.persistedAnomalyType,
          severity: sig.severity,
          detectedAt: new Date(sig.observationWindowEnd),
          windowStart: new Date(sig.observationWindowStart),
          windowEnd: new Date(sig.observationWindowEnd),
          observedValue: sig.observedValue,
          baselineValue: sig.baselineValue,
          deviationScore: sig.deltaPct ?? 0,
          unit: sig.unit,
          estimatedExcessKl: null,
          engineName: sig.engineName,
          engineVersion: sig.engineVersion,
          explanationFactorsJson: {
            ruleType: sig.ruleType,
            zScore: sig.zScore,
            deltaPct: sig.deltaPct,
            confidenceScore: sig.confidenceScore,
            confidenceBand: sig.confidenceBand,
            corroboratedSignals: [...sig.corroboratedSignals],
            sensorCalibrationWarning: sig.sensorCalibrationWarning,
            scheduleContextMissing,
            diagnosticNotes: [...sig.diagnosticNotes],
            weightMethod: 'HEURISTIC_RULE_V1',
          },
          priorityScore: priorityFactors.priorityScore,
          priorityBand: priorityFactors.priorityBand,
          priorityVersion: priorityFactors.version,
          priorityFactorsJson: priorityFactors,
          dataOrigin: sig.dataOrigin,
          batchId,
          initialAssessments: buildInitialCauseWeights({
            anomalyType: sig.persistedAnomalyType,
            meterCalibrationWarning: sig.sensorCalibrationWarning,
            isOverAccounted: snapshot?.status === 'OVER_ACCOUNTED_SUSPECT',
          }),
        });
      }
    }

    const result = await this.store.ingestSignals(
      [...input.zoneIds].sort(),
      candidates,
      {
        actorUserId: params.actorUserId,
        actorRoleSnapshot: params.actorRoleSnapshot,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        evaluatedCount,
        excludedFlowDecreaseCount,
      },
    );

    return {
      evaluatedCount,
      excludedFlowDecreaseCount,
      insertedCount: result.insertedIds.length,
      skippedDuplicateCount: result.skippedDuplicateCount,
      insertedIds: result.insertedIds,
      warnings,
    };
  }

  async triageCase(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    anomalyId: string;
    input: TriageCaseRequest;
  }): Promise<LeakageCaseDossierDto> {
    const { scope, anomalyId, input } = params;

    let pendingDenyAudit: Parameters<LeakageIntelligenceStore['appendAudit']>[0] | null = null;

    try {
      await this.store.withTransaction(async (tx) => {
        // Level 1 lock
        await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomalyId}`);

        // Level 2 lock
        const anomaly = await tx.lockAnomalyForUpdate(anomalyId);
        if (!anomaly || !canAccessZone(scope, anomaly.zoneId, anomaly.districtId)) {
          throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
        }

        if (anomaly.rowVersion !== input.expectedRowVersion) {
          throw new AppError(
            409,
            'STALE_VERSION',
            'Case was modified by another user. Refresh and try again.',
            [{ currentRowVersion: anomaly.rowVersion }],
          );
        }

        // Lock parent inspection rows FOR UPDATE to serialize against Stage 10 observation writes
        const inspections = await tx.loadInspectionsForAnomaly(anomalyId, { forUpdate: true });
        const audits = await tx.loadAuditsForAnomaly(anomalyId);
        const allObs = inspections.flatMap((i) => i.observations);
        const conflicts = reconstructPostConfirmationConflicts({
          anomalyId,
          audits,
          observations: allObs,
        });

        const hasNote = Boolean((input.note ?? input.resolutionNote)?.trim());
        let hasLinkedConfirmation = false;
        let confirmedObs: { id: string; inspectionId: string; serverReceivedAt: string } | null = null;

        if (anomaly.status === 'ESCALATED_TO_INSPECTION' && input.targetStatus === 'CONFIRMED_LEAK') {
          if (!input.confirmedObservationId) {
            pendingDenyAudit = {
              actorUserId: params.actorUserId,
              actorRoleSnapshot: params.actorRoleSnapshot,
              action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
              resourceType: 'anomaly_events',
              resourceId: anomalyId,
              outcome: 'DENY',
              requestId: params.requestId,
              ipAddress: params.ipAddress,
              metadataJson: {
                from: anomaly.status,
                to: input.targetStatus,
                reason: 'CONFIRMATION_OBSERVATION_REQUIRED',
              },
            };
            throw new AppError(
              422,
              'CONFIRMATION_OBSERVATION_REQUIRED',
              'Explicit confirmedObservationId from linked field inspection is required to confirm physical leakage.',
            );
          }

          const qualifyingInsp = inspections.find(
            (i) =>
              CONFIRMED_LEAK_INSPECTION_STATUSES.includes(i.status) &&
              i.observations.some((o) => o.id === input.confirmedObservationId),
          );
          const obs = qualifyingInsp?.observations.find((o) => o.id === input.confirmedObservationId);

          if (!qualifyingInsp || !obs || obs.observedCause !== 'PHYSICAL_LEAKAGE') {
            pendingDenyAudit = {
              actorUserId: params.actorUserId,
              actorRoleSnapshot: params.actorRoleSnapshot,
              action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
              resourceType: 'anomaly_events',
              resourceId: anomalyId,
              outcome: 'DENY',
              requestId: params.requestId,
              ipAddress: params.ipAddress,
              metadataJson: {
                from: anomaly.status,
                to: input.targetStatus,
                reason: 'INVALID_CONFIRMATION_OBSERVATION',
                confirmedObservationId: input.confirmedObservationId,
              },
            };
            throw new AppError(
              422,
              'INVALID_CONFIRMATION_OBSERVATION',
              'Selected observation must belong to a linked qualifying inspection and record PHYSICAL_LEAKAGE.',
            );
          }

          // Reject if any newer observation on the same inspection contradicts PHYSICAL_LEAKAGE
          const newerContradiction = qualifyingInsp.observations.find(
            (other) =>
              other.observedCause !== 'PHYSICAL_LEAKAGE' &&
              compareObservationOrder(
                { id: other.id, serverReceivedAt: other.serverReceivedAt },
                { id: obs.id, serverReceivedAt: obs.serverReceivedAt },
              ) > 0,
          );
          if (newerContradiction) {
            pendingDenyAudit = {
              actorUserId: params.actorUserId,
              actorRoleSnapshot: params.actorRoleSnapshot,
              action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
              resourceType: 'anomaly_events',
              resourceId: anomalyId,
              outcome: 'DENY',
              requestId: params.requestId,
              ipAddress: params.ipAddress,
              metadataJson: {
                from: anomaly.status,
                to: input.targetStatus,
                reason: 'CONTRADICTORY_FIELD_OBSERVATION',
                contestingObservationId: newerContradiction.id,
              },
            };
            throw new AppError(
              409,
              'CONTRADICTORY_FIELD_OBSERVATION',
              'A newer field observation contradicts PHYSICAL_LEAKAGE on this inspection.',
              [
                {
                  contestingObservationId: newerContradiction.id,
                  observedCause: newerContradiction.observedCause,
                  serverReceivedAt: newerContradiction.serverReceivedAt,
                },
              ],
            );
          }

          hasLinkedConfirmation = true;
          confirmedObs = {
            id: obs.id,
            inspectionId: qualifyingInsp.id,
            serverReceivedAt: obs.serverReceivedAt,
          };
        }

        if (anomaly.status === 'CONFIRMED_LEAK' && input.targetStatus === 'RESOLVED') {
          if (conflicts.hasUnresolvedConflict) {
            pendingDenyAudit = {
              actorUserId: params.actorUserId,
              actorRoleSnapshot: params.actorRoleSnapshot,
              action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
              resourceType: 'anomaly_events',
              resourceId: anomalyId,
              outcome: 'DENY',
              requestId: params.requestId,
              ipAddress: params.ipAddress,
              metadataJson: {
                from: anomaly.status,
                to: input.targetStatus,
                reason: 'UNRESOLVED_FIELD_CONFLICT',
                unresolvedConflictKeys: conflicts.unresolvedConflictKeys,
              },
            };
            throw new AppError(
              409,
              'UNRESOLVED_FIELD_CONFLICT',
              'Resolve all post-confirmation contradicting field observations before marking this leak resolved.',
              [{ unresolvedConflictKeys: conflicts.unresolvedConflictKeys }],
            );
          }
          hasLinkedConfirmation = inspections.some(
            (i) =>
              (i.status === 'VERIFIED' || i.status === 'CLOSED') &&
              i.verifications.some((v) => v.outcome === 'APPROVED'),
          );
        }

        // Guard Stage 8 -> Stage 10 hand-off boundary on releasing/re-opening escalated cases
        if (
          anomaly.status === 'ESCALATED_TO_INSPECTION' &&
          (input.targetStatus === 'UNDER_REVIEW' ||
            input.targetStatus === 'AUTHORIZED_UNMETERED' ||
            input.targetStatus === 'METER_FAULT_SUSPECTED' ||
            input.targetStatus === 'FALSE_POSITIVE')
        ) {
          const activeNonReleased = inspections.find(
            (i) =>
              !ACTIVE_INSPECTION_EXCLUDED_STATUSES.includes(i.status) &&
              !RELEASED_INSPECTION_STATUSES.includes(i.status),
          );
          if (activeNonReleased) {
            pendingDenyAudit = {
              actorUserId: params.actorUserId,
              actorRoleSnapshot: params.actorRoleSnapshot,
              action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
              resourceType: 'anomaly_events',
              resourceId: anomalyId,
              outcome: 'DENY',
              requestId: params.requestId,
              ipAddress: params.ipAddress,
              metadataJson: {
                from: anomaly.status,
                to: input.targetStatus,
                reason: 'PRIOR_INSPECTION_MUST_CLOSE',
                priorInspectionId: activeNonReleased.id,
              },
            };
            throw new AppError(
              409,
              'PRIOR_INSPECTION_MUST_CLOSE',
              'Active linked inspection must be released, cancelled, or closed in Maintenance (Stage 10) before returning or reclassifying this anomaly.',
              [
                {
                  priorInspectionId: activeNonReleased.id,
                  workOrderCode: activeNonReleased.workOrderCode,
                  status: activeNonReleased.status,
                },
              ],
            );
          }
        }

        const check = checkTransition(
          ANOMALY_TRANSITIONS,
          anomaly.status,
          input.targetStatus,
          params.actorRoleSnapshot,
          { hasNote, hasLinkedConfirmation },
        );

        if (!check.allowed) {
          pendingDenyAudit = {
            actorUserId: params.actorUserId,
            actorRoleSnapshot: params.actorRoleSnapshot,
            action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
            resourceType: 'anomaly_events',
            resourceId: anomalyId,
            outcome: 'DENY',
            requestId: params.requestId,
            ipAddress: params.ipAddress,
            metadataJson: {
              from: anomaly.status,
              to: input.targetStatus,
              reason: check.reason,
            },
          };
          throw new AppError(422, 'TRANSITION_NOT_ALLOWED', check.reason ?? 'Transition rejected.');
        }

        const updated = await tx.updateAnomalyTriage({
          anomalyId,
          expectedRowVersion: input.expectedRowVersion,
          status: input.targetStatus,
          triagedBy: params.actorUserId,
          triageNotes: (input.note ?? input.resolutionNote)?.trim() || anomaly.triageNotes,
        });

        if (!updated) {
          throw new AppError(409, 'STALE_VERSION', 'Concurrent update detected. Refresh and retry.');
        }

        // Phase 2: Mark matching PHYSICAL_LEAKAGE assessment is_field_verified=true atomically.
        // Never touch unrelated cause categories and never fabricate a row/weight when missing.
        let verifiedAssessments: StoredAssessmentRecord[] = [];
        if (confirmedObs) {
          verifiedAssessments = await tx.setAssessmentFieldVerified({
            anomalyId,
            causeCategory: 'PHYSICAL_LEAKAGE',
            isFieldVerified: true,
          });
        }

        // Level 3: Append immutable audit log(s) last
        if (confirmedObs) {
          await tx.appendAudit({
            actorUserId: params.actorUserId,
            actorRoleSnapshot: params.actorRoleSnapshot,
            action: LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD,
            resourceType: 'anomaly_events',
            resourceId: anomalyId,
            outcome: 'ALLOW',
            requestId: params.requestId,
            ipAddress: params.ipAddress,
            metadataJson: {
              from: anomaly.status,
              to: input.targetStatus,
              inspectionId: confirmedObs.inspectionId,
              confirmedObservationId: confirmedObs.id,
              confirmedObservationServerReceivedAt: confirmedObs.serverReceivedAt,
              physicalLeakageAssessmentFound: verifiedAssessments.length > 0,
              verifiedAssessmentIds: verifiedAssessments.map((a) => a.id),
              note: (input.note ?? '').trim() || null,
            },
          });
        }

        await tx.appendAudit({
          actorUserId: params.actorUserId,
          actorRoleSnapshot: params.actorRoleSnapshot,
          action: LEAKAGE_AUDIT_ACTIONS.CASE_TRIAGED,
          resourceType: 'anomaly_events',
          resourceId: anomalyId,
          outcome: 'ALLOW',
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          metadataJson: {
            from: anomaly.status,
            to: input.targetStatus,
            note: (input.note ?? input.resolutionNote ?? '').trim() || null,
          },
        });
      });
    } catch (error) {
      // Persist DENY audit outside the rolled-back transaction so rejection evidence is never lost
      if (pendingDenyAudit) {
        await this.store.appendAudit(pendingDenyAudit);
      }
      throw error;
    }

    return this.getCaseDossier(scope, anomalyId, 'ENGINEER');
  }

  async updateAssessments(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    anomalyId: string;
    input: UpdateAssessmentsRequest;
  }): Promise<LeakageCaseDossierDto> {
    const { scope, anomalyId, input } = params;
    const sum = input.items.reduce((acc, i) => acc + i.estimatedCauseWeightPct, 0);
    if (Math.abs(sum - 100) > 0.01) {
      throw new AppError(
        422,
        'WEIGHT_SUM_INVALID',
        `Competing cause weights must sum to 100 ± 0.01% (got ${sum.toFixed(2)}%).`,
      );
    }

    let pendingDenyAudit: Parameters<LeakageIntelligenceStore['appendAudit']>[0] | null = null;

    try {
      await this.store.withTransaction(async (tx) => {
        await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomalyId}`);
        const anomaly = await tx.lockAnomalyForUpdate(anomalyId);
        if (!anomaly || !canAccessZone(scope, anomaly.zoneId, anomaly.districtId)) {
          throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
        }

        if (anomaly.rowVersion !== input.expectedRowVersion) {
          throw new AppError(409, 'STALE_VERSION', 'Case was modified. Refresh and retry.');
        }

        const existing = await tx.loadAssessmentsForAnomaly(anomalyId);
        if (existing.some((a) => a.isFieldVerified)) {
          pendingDenyAudit = {
            actorUserId: params.actorUserId,
            actorRoleSnapshot: params.actorRoleSnapshot,
            action: LEAKAGE_AUDIT_ACTIONS.TRANSITION_REJECTED,
            resourceType: 'anomaly_events',
            resourceId: anomalyId,
            outcome: 'DENY',
            requestId: params.requestId,
            ipAddress: params.ipAddress,
            metadataJson: {
              operation: 'UPDATE_ASSESSMENTS',
              reason: 'ASSESSMENT_LOCKED_VERIFIED',
            },
          };
          throw new AppError(
            409,
            'ASSESSMENT_LOCKED_VERIFIED',
            'Competing cause weights are locked after field verification.',
          );
        }

        const beforeWeightMethod = readWeightMethod(anomaly.explanationFactorsJson);
        const updatedExplanation = {
          ...anomaly.explanationFactorsJson,
          weightMethod: 'ENGINEER_OVERRIDE' as const,
        };

        const { previousAssessments, assessments: newAssessments, updatedAnomaly } =
          await tx.replaceAssessments({
            anomalyId,
            zoneId: anomaly.zoneId,
            dataOrigin: anomaly.dataOrigin,
            batchId: anomaly.batchId,
            items: input.items,
            weightMethod: 'ENGINEER_OVERRIDE',
            explanationFactorsJson: updatedExplanation,
            expectedRowVersion: input.expectedRowVersion,
          });

        if (!updatedAnomaly) {
          throw new AppError(409, 'STALE_VERSION', 'Concurrent update detected. Refresh and retry.');
        }

        // Preserve complete before-and-after assessment snapshots in append-only audit history
        await tx.appendAudit({
          actorUserId: params.actorUserId,
          actorRoleSnapshot: params.actorRoleSnapshot,
          action: LEAKAGE_AUDIT_ACTIONS.ASSESSMENTS_UPDATED,
          resourceType: 'anomaly_events',
          resourceId: anomalyId,
          outcome: 'ALLOW',
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          metadataJson: {
            weightMethod: 'ENGINEER_OVERRIDE',
            beforeWeightMethod,
            afterWeightMethod: 'ENGINEER_OVERRIDE',
            before: previousAssessments.map((a) => ({
              id: a.id,
              causeCategory: a.causeCategory,
              estimatedCauseWeightPct: a.probabilityPct,
              evidenceSummary: a.evidenceSummary,
              isFieldVerified: a.isFieldVerified,
              calculationBasis: a.calculationBasis,
              dataOrigin: a.dataOrigin,
              batchId: a.batchId,
              weightMethod: beforeWeightMethod,
            })),
            after: newAssessments.map((a) => ({
              id: a.id,
              causeCategory: a.causeCategory,
              estimatedCauseWeightPct: a.probabilityPct,
              evidenceSummary: a.evidenceSummary,
              isFieldVerified: a.isFieldVerified,
              calculationBasis: a.calculationBasis,
              dataOrigin: a.dataOrigin,
              batchId: a.batchId,
              weightMethod: 'ENGINEER_OVERRIDE',
            })),
            categories: input.items.map((i) => ({
              causeCategory: i.causeCategory,
              estimatedCauseWeightPct: i.estimatedCauseWeightPct,
            })),
          },
        });
      });
    } catch (error) {
      if (pendingDenyAudit) {
        await this.store.appendAudit(pendingDenyAudit);
      }
      throw error;
    }

    return this.getCaseDossier(scope, anomalyId, 'ENGINEER');
  }

  async escalateCase(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    anomalyId: string;
    input: EscalateCaseRequest;
  }): Promise<LeakageCaseDossierDto> {
    const { scope, anomalyId, input } = params;

    await this.store.withTransaction(async (tx) => {
      await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomalyId}`);
      const anomaly = await tx.lockAnomalyForUpdate(anomalyId);
      if (!anomaly || !canAccessZone(scope, anomaly.zoneId, anomaly.districtId)) {
        throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
      }

      if (anomaly.rowVersion !== input.expectedRowVersion) {
        throw new AppError(409, 'STALE_VERSION', 'Case was modified. Refresh and retry.');
      }

      const inspections = await tx.loadInspectionsForAnomaly(anomalyId, { forUpdate: true });
      const activeInsp = inspections.find(
        (i) => !ACTIVE_INSPECTION_EXCLUDED_STATUSES.includes(i.status),
      );
      if (activeInsp) {
        throw new AppError(
          409,
          activeInsp.status === 'OPEN' || activeInsp.status === 'ASSIGNED' || activeInsp.status === 'IN_PROGRESS'
            ? 'ACTIVE_INSPECTION_EXISTS'
            : 'PRIOR_INSPECTION_MUST_CLOSE',
          'An active inspection already exists for this anomaly. Close or cancel it in Maintenance (Stage 10) before escalating again.',
          [
            {
              priorInspectionId: activeInsp.id,
              workOrderCode: activeInsp.workOrderCode,
              status: activeInsp.status,
            },
          ],
        );
      }

      const check = checkTransition(
        ANOMALY_TRANSITIONS,
        anomaly.status,
        'ESCALATED_TO_INSPECTION',
        params.actorRoleSnapshot,
        { hasNote: Boolean(input.note?.trim()) },
      );
      if (!check.allowed) {
        throw new AppError(
          422,
          'TRANSITION_NOT_ALLOWED',
          check.reason ?? 'Case must be UNDER_REVIEW before escalating to inspection.',
        );
      }

      const created = await tx.createOpenInspectionFromAnomaly({
        zoneId: anomaly.zoneId,
        pipelineSegmentId: anomaly.pipelineSegmentId,
        anomalyId: anomaly.id,
        title: input.title,
        description: input.description ?? null,
        priority: anomaly.priorityBand ?? anomaly.severity,
        createdBy: params.actorUserId,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        dataOrigin: anomaly.dataOrigin,
        batchId: anomaly.batchId,
      });

      const updated = await tx.updateAnomalyTriage({
        anomalyId: anomaly.id,
        expectedRowVersion: input.expectedRowVersion,
        status: 'ESCALATED_TO_INSPECTION',
        triagedBy: params.actorUserId,
        triageNotes: input.note?.trim() || anomaly.triageNotes,
      });
      if (!updated) {
        throw new AppError(409, 'STALE_VERSION', 'Concurrent update detected. Refresh and retry.');
      }

      await tx.appendAudit({
        actorUserId: params.actorUserId,
        actorRoleSnapshot: params.actorRoleSnapshot,
        action: LEAKAGE_AUDIT_ACTIONS.INSPECTION_CREATED_FROM_ANOMALY,
        resourceType: 'inspections',
        resourceId: created.id,
        outcome: 'ALLOW',
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadataJson: {
          anomalyId: anomaly.id,
          workOrderCode: created.workOrderCode,
          status: 'OPEN',
        },
      });

      await tx.appendAudit({
        actorUserId: params.actorUserId,
        actorRoleSnapshot: params.actorRoleSnapshot,
        action: LEAKAGE_AUDIT_ACTIONS.ESCALATED_TO_INSPECTION,
        resourceType: 'anomaly_events',
        resourceId: anomaly.id,
        outcome: 'ALLOW',
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadataJson: {
          inspectionId: created.id,
          workOrderCode: created.workOrderCode,
          note: input.note?.trim() || null,
        },
      });
    });

    return this.getCaseDossier(scope, anomalyId, 'ENGINEER');
  }

  async reaffirmConfirmation(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    anomalyId: string;
    input: ReaffirmConfirmationRequest;
  }): Promise<LeakageCaseDossierDto> {
    const { scope, anomalyId, input } = params;

    await this.store.withTransaction(async (tx) => {
      await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomalyId}`);
      const anomaly = await tx.lockAnomalyForUpdate(anomalyId);
      if (!anomaly || !canAccessZone(scope, anomaly.zoneId, anomaly.districtId)) {
        throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
      }
      if (anomaly.rowVersion !== input.expectedRowVersion) {
        throw new AppError(409, 'STALE_VERSION', 'Case was modified. Refresh and retry.');
      }
      if (anomaly.status !== 'CONFIRMED_LEAK') {
        throw new AppError(
          422,
          'INVALID_CONFLICT_STATE',
          'Confirmation can only be reaffirmed while the case is CONFIRMED_LEAK.',
        );
      }

      const inspections = await tx.loadInspectionsForAnomaly(anomalyId, { forUpdate: true });
      const audits = await tx.loadAuditsForAnomaly(anomalyId);
      const conflicts = reconstructPostConfirmationConflicts({
        anomalyId,
        audits,
        observations: inspections.flatMap((i) => i.observations),
      });

      if (conflicts.activeConfirmationAuditId !== input.confirmationAuditId) {
        throw new AppError(
          409,
          'CONFIRMATION_CYCLE_MISMATCH',
          'Specified confirmationAuditId does not match the active confirmation cycle.',
        );
      }

      const unresolvedSet = new Set(conflicts.unresolvedConflictKeys);
      const unknownKeys = input.conflictKeysResolved.filter((k) => !unresolvedSet.has(k));
      if (unknownKeys.length > 0) {
        throw new AppError(
          422,
          'INVALID_CONFLICT_KEYS',
          'One or more conflict keys are not currently unresolved.',
          [{ unknownKeys }],
        );
      }

      const updated = await tx.updateAnomalyTriage({
        anomalyId,
        expectedRowVersion: input.expectedRowVersion,
        status: 'CONFIRMED_LEAK',
        triagedBy: params.actorUserId,
        triageNotes: input.rationale,
      });
      if (!updated) {
        throw new AppError(409, 'STALE_VERSION', 'Concurrent update detected.');
      }

      await tx.appendAudit({
        actorUserId: params.actorUserId,
        actorRoleSnapshot: params.actorRoleSnapshot,
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_REAFFIRMED,
        resourceType: 'anomaly_events',
        resourceId: anomalyId,
        outcome: 'ALLOW',
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadataJson: {
          confirmationAuditId: input.confirmationAuditId,
          conflictKeysResolved: [...new Set(input.conflictKeysResolved)],
          rationale: input.rationale,
        },
      });
    });

    return this.getCaseDossier(scope, anomalyId, 'ENGINEER');
  }

  async overturnConfirmation(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    anomalyId: string;
    input: OverturnConfirmationRequest;
  }): Promise<LeakageCaseDossierDto> {
    const { scope, anomalyId, input } = params;

    await this.store.withTransaction(async (tx) => {
      await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomalyId}`);
      const anomaly = await tx.lockAnomalyForUpdate(anomalyId);
      if (!anomaly || !canAccessZone(scope, anomaly.zoneId, anomaly.districtId)) {
        throw new AppError(404, 'LEAKAGE_CASE_NOT_FOUND', 'Leakage case not found or out of scope.');
      }
      if (anomaly.rowVersion !== input.expectedRowVersion) {
        throw new AppError(409, 'STALE_VERSION', 'Case was modified. Refresh and retry.');
      }

      const check = checkTransition(
        ANOMALY_TRANSITIONS,
        anomaly.status,
        input.targetStatus,
        params.actorRoleSnapshot,
        { hasNote: true },
      );
      if (!check.allowed) {
        throw new AppError(
          422,
          'TRANSITION_NOT_ALLOWED',
          check.reason ?? 'Overturning confirmation must transition CONFIRMED_LEAK to UNDER_REVIEW.',
        );
      }

      const inspections = await tx.loadInspectionsForAnomaly(anomalyId, { forUpdate: true });
      const audits = await tx.loadAuditsForAnomaly(anomalyId);
      const conflicts = reconstructPostConfirmationConflicts({
        anomalyId,
        audits,
        observations: inspections.flatMap((i) => i.observations),
      });

      if (conflicts.activeConfirmationAuditId !== input.confirmationAuditId) {
        throw new AppError(
          409,
          'CONFIRMATION_CYCLE_MISMATCH',
          'Specified confirmationAuditId does not match the active confirmation cycle.',
        );
      }

      const unresolvedSet = new Set(conflicts.unresolvedConflictKeys);
      const unknownKeys = input.conflictKeysResolved.filter((k) => !unresolvedSet.has(k));
      if (unknownKeys.length > 0) {
        throw new AppError(
          422,
          'INVALID_CONFLICT_KEYS',
          'One or more conflict keys are not currently unresolved.',
          [{ unknownKeys }],
        );
      }

      const updated = await tx.updateAnomalyTriage({
        anomalyId,
        expectedRowVersion: input.expectedRowVersion,
        status: input.targetStatus,
        triagedBy: params.actorUserId,
        triageNotes: input.rationale,
      });
      if (!updated) {
        throw new AppError(409, 'STALE_VERSION', 'Concurrent update detected.');
      }

      // Phase 2: Clear is_field_verified on PHYSICAL_LEAKAGE assessment while preserving prior verification in immutable audit log
      const existingAssessments = await tx.loadAssessmentsForAnomaly(anomalyId);
      const priorVerifiedAssessments = existingAssessments.filter((a) => a.isFieldVerified);
      const clearedAssessments = await tx.setAssessmentFieldVerified({
        anomalyId,
        causeCategory: 'PHYSICAL_LEAKAGE',
        isFieldVerified: false,
      });

      await tx.appendAudit({
        actorUserId: params.actorUserId,
        actorRoleSnapshot: params.actorRoleSnapshot,
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_OVERTURNED,
        resourceType: 'anomaly_events',
        resourceId: anomalyId,
        outcome: 'ALLOW',
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        metadataJson: {
          confirmationAuditId: input.confirmationAuditId,
          conflictKeysResolved: [...new Set(input.conflictKeysResolved)],
          from: anomaly.status,
          to: input.targetStatus,
          rationale: input.rationale,
          clearedAssessmentIds: clearedAssessments.map((a) => a.id),
          priorVerifiedAssessments: priorVerifiedAssessments.map((a) => ({
            id: a.id,
            causeCategory: a.causeCategory,
            estimatedCauseWeightPct: a.probabilityPct,
            evidenceSummary: a.evidenceSummary,
            isFieldVerified: a.isFieldVerified,
            dataOrigin: a.dataOrigin,
            batchId: a.batchId,
          })),
        },
      });
    });

    return this.getCaseDossier(scope, anomalyId, 'ENGINEER');
  }

  async recomputePriority(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    input: RecomputePriorityRequest;
  }): Promise<RecomputePriorityResponseDto> {
    const dataset = await this.store.loadDataset(params.scope);
    const targets = dataset.anomalies.filter((a) => {
      if (params.input.anomalyIds && !params.input.anomalyIds.includes(a.id)) return false;
      if (params.input.zoneIds && !params.input.zoneIds.includes(a.zoneId)) return false;
      return true;
    });

    const updatedIds: string[] = [];
    let skippedCount = 0;

    await this.store.withTransaction(async (tx) => {
      for (const target of [...targets].sort((a, b) => a.id.localeCompare(b.id))) {
        await tx.acquireAdvisoryLock(`neerguard:leakage_case:${target.id}`);
        const live = await tx.lockAnomalyForUpdate(target.id);
        if (!live || !canAccessZone(params.scope, live.zoneId, live.districtId)) {
          skippedCount += 1;
          continue;
        }

        const liveAnomalies = dataset.anomalies.map((a) => (a.id === live.id ? live : a));
        const factors = computePriorityForStoredAnomaly(
          live,
          liveAnomalies,
          dataset.balanceSnapshots,
        );

        const unchanged =
          live.priorityScore === factors.priorityScore &&
          live.priorityBand === factors.priorityBand &&
          live.priorityVersion === factors.version &&
          live.priorityFactorsJson?.confidenceScore === factors.confidenceScore &&
          live.priorityFactorsJson?.confidenceBand === factors.confidenceBand;

        if (unchanged) {
          skippedCount += 1;
          continue;
        }

        const updated = await tx.updateAnomalyPriority({
          anomalyId: live.id,
          expectedRowVersion: live.rowVersion,
          priorityScore: factors.priorityScore,
          priorityBand: factors.priorityBand,
          priorityVersion: factors.version,
          priorityFactorsJson: factors,
        });

        if (!updated) {
          skippedCount += 1;
          continue;
        }
        updatedIds.push(live.id);
      }

      if (updatedIds.length > 0) {
        await tx.appendAudit({
          actorUserId: params.actorUserId,
          actorRoleSnapshot: params.actorRoleSnapshot,
          action: LEAKAGE_AUDIT_ACTIONS.PRIORITY_RECOMPUTED,
          resourceType: 'anomaly_events',
          resourceId: updatedIds[0],
          outcome: 'ALLOW',
          requestId: params.requestId,
          ipAddress: params.ipAddress,
          metadataJson: {
            priorityVersion: LEAKAGE_PRIORITY_VERSION,
            targetCount: targets.length,
            recomputedCount: updatedIds.length,
            skippedCount,
            updatedIds: updatedIds.slice(0, 50),
          },
        });
      }
    });

    return {
      priorityVersion: LEAKAGE_PRIORITY_VERSION,
      recomputedCount: updatedIds.length,
      skippedCount,
      updatedIds,
    };
  }

  async reconcileConflicts(params: {
    scope: AccessScope;
    actorUserId: string;
    actorRoleSnapshot: 'ENGINEER';
    requestId: string | null;
    ipAddress: string | null;
    input: ReconcileConflictsRequest;
  }): Promise<ReconcileConflictsResponseDto> {
    const dataset = await this.store.loadDataset(params.scope);
    const confirmedCases = dataset.anomalies.filter(
      (a) =>
        a.status === 'CONFIRMED_LEAK' &&
        (!params.input.anomalyId || a.id === params.input.anomalyId),
    );

    let contestedCases = 0;
    let newConflictEventsLogged = 0;

    for (const anomaly of confirmedCases) {
      await this.store.withTransaction(async (tx) => {
        await tx.acquireAdvisoryLock(`neerguard:leakage_case:${anomaly.id}`);
        const inspections = await tx.loadInspectionsForAnomaly(anomaly.id, { forUpdate: true });
        const audits = await tx.loadAuditsForAnomaly(anomaly.id);
        const state = reconstructPostConfirmationConflicts({
          anomalyId: anomaly.id,
          audits,
          observations: inspections.flatMap((i) => i.observations),
        });

        if (!state.hasUnresolvedConflict || !state.activeConfirmationAuditId) {
          return;
        }
        contestedCases += 1;

        const alreadyLogged = new Set(
          audits
            .filter((a) => a.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_CONTESTED)
            .map((a) => (typeof a.metadataJson.conflictKey === 'string' ? a.metadataJson.conflictKey : '')),
        );

        for (const conflict of state.conflicts) {
          if (conflict.resolved || alreadyLogged.has(conflict.conflictKey)) continue;
          await tx.appendAudit({
            actorUserId: params.actorUserId,
            actorRoleSnapshot: params.actorRoleSnapshot,
            action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_CONTESTED,
            resourceType: 'anomaly_events',
            resourceId: anomaly.id,
            outcome: 'ALLOW',
            requestId: params.requestId,
            ipAddress: params.ipAddress,
            metadataJson: {
              conflictKey: conflict.conflictKey,
              confirmationAuditId: state.activeConfirmationAuditId,
              contestingObservationId: conflict.contestingObservationId,
              observedCause: conflict.observedCause,
              serverReceivedAt: conflict.serverReceivedAt,
            },
          });
          newConflictEventsLogged += 1;
        }
      });
    }

    return {
      scannedConfirmedCases: confirmedCases.length,
      contestedCases,
      newConflictEventsLogged,
    };
  }
}

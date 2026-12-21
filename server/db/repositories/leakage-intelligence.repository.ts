import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type {
  AnomalyStatus,
  AnomalyType,
  CalculationBasis,
  DataOrigin,
  InspectionStatus,
  LossCauseCategory,
  SeverityLevel,
} from '../../../shared/enums.ts';
import type {
  BalanceSnapshotStatus,
  LeakagePriorityFactors,
  MeterOperationalStatus,
  PipeMaterialCode,
} from '../../../shared/leakage-prioritisation.ts';
import type {
  AuditEventForConflict,
  CauseWeightMethod,
  ObservationForConflict,
} from '../../../shared/leakage-intelligence.ts';
import type { AccessScope } from '../../../shared/permissions.ts';
import type { NeerguardDatabase } from '../index.ts';
import { wrapDatabaseError } from '../errors.ts';
import { auditLogs } from '../schema/audit.ts';
import {
  distributionZones,
  flowMeters,
  pipelineSegments,
} from '../schema/infrastructure.ts';
import { districts } from '../schema/jurisdiction.ts';
import { anomalyEvents, waterLossAssessments } from '../schema/leakage.ts';
import {
  inspectionObservations,
  inspections,
  repairRecords,
  repairVerifications,
} from '../schema/maintenance.ts';
import { dataProvenanceBatches } from '../schema/provenance.ts';
import { waterBalanceSnapshots } from '../schema/water-balance.ts';
import {
  acquireDomainAdvisoryLock,
  appendAuditLog,
  type DbOrTx,
} from './audit.repository.ts';
import {
  createInspectionWorkOrderFromAnomaly,
  type CreatedInspectionWorkOrder,
} from './maintenance.repository.ts';

function toNumberOrNull(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface ZoneRefRecord {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
}

export interface StoredAnomalyRecord {
  id: string;
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  meterId: string | null;
  meterCode: string | null;
  meterStatus: MeterOperationalStatus | null;
  meterLastCalibratedAt: string | null;
  pipelineSegmentId: string | null;
  pipelineSegmentCode: string | null;
  pipeMaterial: PipeMaterialCode | null;
  pipeDiameterMm: number | null;
  pipeLengthM: number | null;
  pipeInstalledYear: number | null;
  pipeConditionScore: number | null;
  dedupKey: string | null;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  status: AnomalyStatus;
  priorityScore: number | null;
  priorityBand: SeverityLevel | null;
  priorityVersion: string | null;
  priorityFactorsJson: Record<string, unknown> | null;
  detectedAt: string;
  windowStart: string;
  windowEnd: string;
  observedValue: number;
  baselineValue: number;
  deviationScore: number;
  unit: string;
  estimatedExcessKl: number | null;
  calculationBasis: CalculationBasis;
  engineName: string;
  engineVersion: string;
  explanationFactorsJson: Record<string, unknown>;
  triagedBy: string | null;
  triagedAt: string | null;
  triageNotes: string | null;
  rowVersion: number;
  updatedAt: string;
  dataOrigin: DataOrigin;
  batchId: string;
}

export interface StoredAssessmentRecord {
  id: string;
  anomalyId: string;
  zoneId: string;
  causeCategory: LossCauseCategory;
  probabilityPct: number;
  calculationBasis: CalculationBasis;
  evidenceSummary: string;
  isFieldVerified: boolean;
  dataOrigin: DataOrigin;
  batchId: string;
  createdAt: string;
}

export interface StoredInspectionRecord {
  id: string;
  workOrderCode: string;
  zoneId: string;
  pipelineSegmentId: string | null;
  anomalyId: string;
  title: string;
  description: string | null;
  priority: SeverityLevel;
  status: InspectionStatus;
  assignedTo: string | null;
  dueAt: string | null;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
  observations: ObservationForConflict[];
  observationMeta: Map<string, { meterConditionNote: string | null }>;
  repairs: {
    id: string;
    actionTaken: string;
    status: string;
    completedAt: string | null;
    estimatedLossSavedKlDay: number | null;
  }[];
  verifications: {
    id: string;
    outcome: 'PENDING' | 'APPROVED' | 'REJECTED_REOPEN';
    reviewNotes: string | null;
    submittedAt: string;
    reviewedAt: string | null;
  }[];
}

export interface StoredBalanceContextRecord {
  snapshotId: string;
  zoneId: string;
  periodStart: string;
  periodEnd: string;
  dataOrigin: DataOrigin;
  sivKl: number;
  sivMld: number;
  nrwPct: number | null;
  estimatedResidualRealLossKl: number;
  uncertaintyMarginKl: number;
  dataCompletenessPct: number;
  diagnosticFlags: string[];
  status: BalanceSnapshotStatus;
}

export interface StoredAuditRecord extends AuditEventForConflict {
  actorUserId: string | null;
  actorRoleSnapshot: string | null;
  resourceType: string;
  resourceId: string | null;
  outcome: 'ALLOW' | 'DENY' | 'ERROR';
}

export interface LeakageDataset {
  zones: ZoneRefRecord[];
  anomalies: StoredAnomalyRecord[];
  assessments: StoredAssessmentRecord[];
  inspections: StoredInspectionRecord[];
  balanceSnapshots: StoredBalanceContextRecord[];
  audits: StoredAuditRecord[];
}

export interface IngestAnomalyInsert {
  zoneId: string;
  pipelineSegmentId: string | null;
  meterId: string | null;
  dedupKey: string;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  detectedAt: Date;
  windowStart: Date;
  windowEnd: Date;
  observedValue: number;
  baselineValue: number;
  deviationScore: number;
  unit: string;
  estimatedExcessKl: number | null;
  engineName: string;
  engineVersion: string;
  explanationFactorsJson: Record<string, unknown>;
  priorityScore: number;
  priorityBand: SeverityLevel;
  priorityVersion: string;
  priorityFactorsJson: LeakagePriorityFactors;
  dataOrigin: DataOrigin;
  batchId: string;
  initialAssessments: {
    causeCategory: LossCauseCategory;
    estimatedCauseWeightPct: number;
    evidenceSummary: string;
  }[];
}

export interface InspectionLockOptions {
  forUpdate?: boolean;
  forShare?: boolean;
}

export interface LeakageTransactionContext {
  acquireAdvisoryLock(key: string): Promise<void>;
  lockAnomalyForUpdate(anomalyId: string): Promise<StoredAnomalyRecord | null>;
  loadInspectionsForAnomaly(
    anomalyId: string,
    lockOptions?: boolean | InspectionLockOptions,
  ): Promise<StoredInspectionRecord[]>;
  loadAssessmentsForAnomaly(anomalyId: string): Promise<StoredAssessmentRecord[]>;
  loadAuditsForAnomaly(anomalyId: string): Promise<StoredAuditRecord[]>;
  updateAnomalyTriage(input: {
    anomalyId: string;
    expectedRowVersion: number;
    status: AnomalyStatus;
    triagedBy: string;
    triageNotes: string | null;
    explanationFactorsJson?: Record<string, unknown>;
  }): Promise<StoredAnomalyRecord | null>;
  updateAnomalyPriority(input: {
    anomalyId: string;
    expectedRowVersion: number;
    priorityScore: number;
    priorityBand: SeverityLevel;
    priorityVersion: string;
    priorityFactorsJson: LeakagePriorityFactors;
  }): Promise<StoredAnomalyRecord | null>;
  setAssessmentFieldVerified(input: {
    anomalyId: string;
    causeCategory: LossCauseCategory;
    isFieldVerified: boolean;
  }): Promise<StoredAssessmentRecord[]>;
  replaceAssessments(input: {
    anomalyId: string;
    zoneId: string;
    dataOrigin: DataOrigin;
    batchId: string;
    items: {
      causeCategory: LossCauseCategory;
      estimatedCauseWeightPct: number;
      evidenceSummary: string;
    }[];
    weightMethod: CauseWeightMethod;
    explanationFactorsJson: Record<string, unknown>;
    expectedRowVersion: number;
  }): Promise<{
    previousAssessments: StoredAssessmentRecord[];
    assessments: StoredAssessmentRecord[];
    updatedAnomaly: StoredAnomalyRecord | null;
  }>;
  createOpenInspectionFromAnomaly(input: {
    zoneId: string;
    pipelineSegmentId: string | null;
    anomalyId: string;
    title: string;
    description: string | null;
    priority: SeverityLevel;
    createdBy: string;
    dueAt: Date | null;
    dataOrigin: DataOrigin;
    batchId: string;
  }): Promise<CreatedInspectionWorkOrder>;
  appendAudit(input: {
    actorUserId: string;
    actorRoleSnapshot: string;
    action: string;
    resourceType: string;
    resourceId: string;
    outcome: 'ALLOW' | 'DENY' | 'ERROR';
    requestId: string | null;
    ipAddress: string | null;
    metadataJson: Record<string, unknown>;
  }): Promise<StoredAuditRecord>;
}

export interface LeakageIntelligenceStore {
  readonly isConfigured: boolean;
  loadDataset(scope: AccessScope, filters?: { zoneId?: string; districtId?: string; dataOrigin?: DataOrigin }): Promise<LeakageDataset>;
  findAnomalyById(scope: AccessScope, anomalyId: string): Promise<{
    anomaly: StoredAnomalyRecord;
    assessments: StoredAssessmentRecord[];
    inspections: StoredInspectionRecord[];
    balanceSnapshots: StoredBalanceContextRecord[];
    audits: StoredAuditRecord[];
  } | null>;
  resolveProvenanceBatchIdForOrigin(zoneId: string, dataOrigin: DataOrigin): Promise<string | null>;
  ingestSignals(
    zoneIdsSorted: readonly string[],
    items: readonly IngestAnomalyInsert[],
    audit: {
      actorUserId: string;
      actorRoleSnapshot: string;
      requestId: string | null;
      ipAddress: string | null;
      periodStart: string;
      periodEnd: string;
      evaluatedCount: number;
      excludedFlowDecreaseCount: number;
    },
  ): Promise<{ insertedIds: string[]; skippedDuplicateCount: number }>;
  withTransaction<T>(fn: (tx: LeakageTransactionContext) => Promise<T>): Promise<T>;
  appendAudit(input: {
    actorUserId: string | null;
    actorRoleSnapshot: string;
    action: string;
    resourceType: string;
    resourceId: string | null;
    outcome: 'ALLOW' | 'DENY' | 'ERROR';
    requestId: string | null;
    ipAddress: string | null;
    metadataJson: Record<string, unknown>;
  }): Promise<StoredAuditRecord>;
}

export function deriveBalanceSnapshotStatus(params: {
  sivKl: number;
  dataCompletenessPct: number;
  estimatedResidualRealLossKl: number;
  uncertaintyMarginKl: number;
  diagnosticFlags: readonly string[];
}): BalanceSnapshotStatus {
  const flags = new Set(params.diagnosticFlags);
  if (flags.has('INVALID_SIV') || params.sivKl <= 0) {
    return 'INVALID_SIV';
  }
  if (flags.has('OVER_ACCOUNTED_SUSPECT') || params.estimatedResidualRealLossKl < 0) {
    return 'OVER_ACCOUNTED_SUSPECT';
  }
  if (flags.has('INCOMPLETE_METER_DATA') || params.dataCompletenessPct < 70) {
    return 'INCOMPLETE_METER_DATA';
  }
  if (
    flags.has('RESIDUAL_EXCEEDS_UNCERTAINTY') ||
    params.estimatedResidualRealLossKl > params.uncertaintyMarginKl
  ) {
    return 'RESIDUAL_EXCEEDS_UNCERTAINTY';
  }
  return 'WITHIN_UNCERTAINTY_BAND';
}

function buildScopeCondition(scope: AccessScope) {
  if (scope.hasStatewideRead) {
    return undefined;
  }
  const clauses = [];
  if (scope.districtIds.length > 0) {
    clauses.push(inArray(distributionZones.districtId, [...scope.districtIds]));
  }
  if (scope.zoneIds.length > 0) {
    clauses.push(inArray(distributionZones.id, [...scope.zoneIds]));
  }
  if (clauses.length === 0) {
    return sql`false`;
  }
  return clauses.length === 1 ? clauses[0] : or(...clauses);
}

async function loadInspectionsBundle(
  db: DbOrTx,
  anomalyIds: readonly string[],
  options?: InspectionLockOptions,
): Promise<StoredInspectionRecord[]> {
  if (anomalyIds.length === 0) return [];

  const inspQuery = db
    .select()
    .from(inspections)
    .where(inArray(inspections.anomalyId, [...anomalyIds]))
    .orderBy(desc(inspections.createdAt), desc(inspections.id));

  // Lock parent inspection rows FOR UPDATE during confirmation/triage/conflict transitions
  // so concurrent Stage 10 observation writes serialize cleanly against Stage 8 reads.
  const inspRows = options?.forUpdate
    ? await inspQuery.for('update')
    : options?.forShare
      ? await inspQuery.for('share')
      : await inspQuery;
  if (inspRows.length === 0) return [];

  const inspIds = inspRows.map((i) => i.id);

  const [obsRows, repRows, verRows] = await Promise.all([
    db
      .select()
      .from(inspectionObservations)
      .where(inArray(inspectionObservations.inspectionId, inspIds))
      .orderBy(desc(inspectionObservations.serverReceivedAt), desc(inspectionObservations.id)),
    db
      .select()
      .from(repairRecords)
      .where(inArray(repairRecords.inspectionId, inspIds))
      .orderBy(desc(repairRecords.createdAt), desc(repairRecords.id)),
    db
      .select()
      .from(repairVerifications)
      .where(inArray(repairVerifications.inspectionId, inspIds))
      .orderBy(desc(repairVerifications.submittedAt), desc(repairVerifications.id)),
  ]);

  const obsByInsp = new Map<string, ObservationForConflict[]>();
  const metaByInsp = new Map<string, Map<string, { meterConditionNote: string | null }>>();
  for (const o of obsRows) {
    const list = obsByInsp.get(o.inspectionId) ?? [];
    list.push({
      id: o.id,
      inspectionId: o.inspectionId,
      observedCause: o.observedCause,
      notes: o.notes,
      estimatedLeakLps: toNumberOrNull(o.estimatedLeakLps),
      serverReceivedAt: o.serverReceivedAt.toISOString(),
      clientRecordedAt: o.clientRecordedAt ? o.clientRecordedAt.toISOString() : null,
      syncSource: o.syncSource,
    });
    obsByInsp.set(o.inspectionId, list);
    const metaMap = metaByInsp.get(o.inspectionId) ?? new Map();
    metaMap.set(o.id, { meterConditionNote: o.meterConditionNote ?? null });
    metaByInsp.set(o.inspectionId, metaMap);
  }

  const repByInsp = new Map<string, StoredInspectionRecord['repairs']>();
  for (const r of repRows) {
    const list = repByInsp.get(r.inspectionId) ?? [];
    list.push({
      id: r.id,
      actionTaken: r.actionTaken,
      status: r.status,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      estimatedLossSavedKlDay: toNumberOrNull(r.estimatedLossSavedKlDay),
    });
    repByInsp.set(r.inspectionId, list);
  }

  const verByInsp = new Map<string, StoredInspectionRecord['verifications']>();
  for (const v of verRows) {
    const list = verByInsp.get(v.inspectionId) ?? [];
    list.push({
      id: v.id,
      outcome: v.outcome,
      reviewNotes: v.reviewNotes ?? null,
      submittedAt: v.submittedAt.toISOString(),
      reviewedAt: v.reviewedAt ? v.reviewedAt.toISOString() : null,
    });
    verByInsp.set(v.inspectionId, list);
  }

  return inspRows.map((i) => ({
    id: i.id,
    workOrderCode: i.workOrderCode,
    zoneId: i.zoneId,
    pipelineSegmentId: i.pipelineSegmentId ?? null,
    anomalyId: i.anomalyId!,
    title: i.title,
    description: i.description ?? null,
    priority: i.priority,
    status: i.status,
    assignedTo: i.assignedTo ?? null,
    dueAt: i.dueAt ? i.dueAt.toISOString() : null,
    rowVersion: i.rowVersion,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
    observations: obsByInsp.get(i.id) ?? [],
    observationMeta: metaByInsp.get(i.id) ?? new Map(),
    repairs: repByInsp.get(i.id) ?? [],
    verifications: verByInsp.get(i.id) ?? [],
  }));
}

async function mapAnomalyRow(db: DbOrTx, anomalyId: string, forUpdate = false): Promise<StoredAnomalyRecord | null> {
  const baseQuery = db
    .select({
      anomaly: anomalyEvents,
      zoneCode: distributionZones.code,
      zoneNameEn: distributionZones.nameEn,
      zoneNameTa: distributionZones.nameTa,
      districtId: distributionZones.districtId,
      districtCode: districts.code,
      districtNameEn: districts.nameEn,
      districtNameTa: districts.nameTa,
      meterCode: flowMeters.meterCode,
      meterStatus: flowMeters.status,
      meterLastCalibratedAt: flowMeters.lastCalibratedAt,
      segmentCode: pipelineSegments.segmentCode,
      pipeMaterial: pipelineSegments.material,
      pipeDiameterMm: pipelineSegments.diameterMm,
      pipeLengthM: pipelineSegments.lengthM,
      pipeInstalledYear: pipelineSegments.installedYear,
      pipeConditionScore: pipelineSegments.conditionScore,
    })
    .from(anomalyEvents)
    .innerJoin(distributionZones, eq(anomalyEvents.zoneId, distributionZones.id))
    .innerJoin(districts, eq(distributionZones.districtId, districts.id))
    .leftJoin(flowMeters, eq(anomalyEvents.meterId, flowMeters.id))
    .leftJoin(pipelineSegments, eq(anomalyEvents.pipelineSegmentId, pipelineSegments.id))
    .where(eq(anomalyEvents.id, anomalyId))
    .limit(1);

  if (forUpdate) {
    // Lock strictly the anomaly row first before reading joined context
    const locked = await db
      .select({ id: anomalyEvents.id })
      .from(anomalyEvents)
      .where(eq(anomalyEvents.id, anomalyId))
      .for('update');
    if (locked.length === 0) return null;
  }

  const [row] = await baseQuery;
  if (!row) return null;

  return {
    id: row.anomaly.id,
    zoneId: row.anomaly.zoneId,
    zoneCode: row.zoneCode,
    zoneNameEn: row.zoneNameEn,
    zoneNameTa: row.zoneNameTa,
    districtId: row.districtId,
    districtCode: row.districtCode,
    districtNameEn: row.districtNameEn,
    districtNameTa: row.districtNameTa,
    meterId: row.anomaly.meterId ?? null,
    meterCode: row.meterCode ?? null,
    meterStatus: row.meterStatus ?? null,
    meterLastCalibratedAt: row.meterLastCalibratedAt ? String(row.meterLastCalibratedAt) : null,
    pipelineSegmentId: row.anomaly.pipelineSegmentId ?? null,
    pipelineSegmentCode: row.segmentCode ?? null,
    pipeMaterial: (row.pipeMaterial as PipeMaterialCode | null) ?? null,
    pipeDiameterMm: row.pipeDiameterMm ?? null,
    pipeLengthM: toNumberOrNull(row.pipeLengthM),
    pipeInstalledYear: row.pipeInstalledYear ?? null,
    pipeConditionScore: toNumberOrNull(row.pipeConditionScore),
    dedupKey: row.anomaly.dedupKey ?? null,
    anomalyType: row.anomaly.anomalyType,
    severity: row.anomaly.severity,
    status: row.anomaly.status,
    priorityScore: toNumberOrNull(row.anomaly.priorityScore),
    priorityBand: row.anomaly.priorityBand ?? null,
    priorityVersion: row.anomaly.priorityVersion ?? null,
    priorityFactorsJson: row.anomaly.priorityFactorsJson ?? null,
    detectedAt: row.anomaly.detectedAt.toISOString(),
    windowStart: row.anomaly.windowStart.toISOString(),
    windowEnd: row.anomaly.windowEnd.toISOString(),
    observedValue: Number(row.anomaly.observedValue),
    baselineValue: Number(row.anomaly.baselineValue),
    deviationScore: Number(row.anomaly.deviationScore),
    unit: row.anomaly.unit,
    estimatedExcessKl: toNumberOrNull(row.anomaly.estimatedExcessKl),
    calculationBasis: row.anomaly.calculationBasis,
    engineName: row.anomaly.engineName,
    engineVersion: row.anomaly.engineVersion,
    explanationFactorsJson: row.anomaly.explanationFactorsJson,
    triagedBy: row.anomaly.triagedBy ?? null,
    triagedAt: row.anomaly.triagedAt ? row.anomaly.triagedAt.toISOString() : null,
    triageNotes: row.anomaly.triageNotes ?? null,
    rowVersion: row.anomaly.rowVersion,
    updatedAt: row.anomaly.updatedAt.toISOString(),
    dataOrigin: row.anomaly.dataOrigin,
    batchId: row.anomaly.batchId,
  };
}

function createTxContext(tx: DbOrTx): LeakageTransactionContext {
  return {
    async acquireAdvisoryLock(key: string) {
      await acquireDomainAdvisoryLock(tx, key);
    },
    async lockAnomalyForUpdate(anomalyId: string) {
      return mapAnomalyRow(tx, anomalyId, true);
    },
    async loadInspectionsForAnomaly(anomalyId: string, lockOptions?: boolean | InspectionLockOptions) {
      const normalized: InspectionLockOptions | undefined =
        typeof lockOptions === 'boolean'
          ? lockOptions
            ? { forUpdate: true }
            : undefined
          : lockOptions;
      return loadInspectionsBundle(tx, [anomalyId], normalized);
    },
    async loadAssessmentsForAnomaly(anomalyId: string) {
      const rows = await tx
        .select()
        .from(waterLossAssessments)
        .where(eq(waterLossAssessments.anomalyId, anomalyId))
        .orderBy(desc(waterLossAssessments.probabilityPct));
      return rows.map((a) => ({
        id: a.id,
        anomalyId: a.anomalyId!,
        zoneId: a.zoneId,
        causeCategory: a.causeCategory,
        probabilityPct: Number(a.probabilityPct),
        calculationBasis: a.calculationBasis,
        evidenceSummary: a.evidenceSummary,
        isFieldVerified: a.isFieldVerified,
        dataOrigin: a.dataOrigin,
        batchId: a.batchId,
        createdAt: a.createdAt.toISOString(),
      }));
    },
    async loadAuditsForAnomaly(anomalyId: string) {
      const rows = await tx
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.resourceType, 'anomaly_events'),
            eq(auditLogs.resourceId, anomalyId),
          ),
        )
        .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id));
      return rows.map((r) => ({
        id: r.id,
        action: r.action,
        actorUserId: r.actorUserId ?? null,
        actorRoleSnapshot: r.actorRoleSnapshot ?? null,
        resourceType: r.resourceType,
        resourceId: r.resourceId ?? null,
        outcome: r.outcome,
        occurredAt: r.occurredAt.toISOString(),
        metadataJson: r.metadataJson ?? {},
      }));
    },
    async updateAnomalyTriage(input) {
      const [updated] = await tx
        .update(anomalyEvents)
        .set({
          status: input.status,
          triagedBy: input.triagedBy,
          triagedAt: new Date(),
          triageNotes: input.triageNotes,
          rowVersion: sql`${anomalyEvents.rowVersion} + 1`,
          updatedAt: new Date(),
          ...(input.explanationFactorsJson ? { explanationFactorsJson: input.explanationFactorsJson } : {}),
        })
        .where(
          and(
            eq(anomalyEvents.id, input.anomalyId),
            eq(anomalyEvents.rowVersion, input.expectedRowVersion),
          ),
        )
        .returning({ id: anomalyEvents.id });
      if (!updated) return null;
      return mapAnomalyRow(tx, input.anomalyId, false);
    },
    async updateAnomalyPriority(input) {
      const [updated] = await tx
        .update(anomalyEvents)
        .set({
          priorityScore: input.priorityScore.toFixed(2),
          priorityBand: input.priorityBand,
          priorityVersion: input.priorityVersion,
          priorityFactorsJson: input.priorityFactorsJson as unknown as Record<string, unknown>,
          rowVersion: sql`${anomalyEvents.rowVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(anomalyEvents.id, input.anomalyId),
            eq(anomalyEvents.rowVersion, input.expectedRowVersion),
          ),
        )
        .returning({ id: anomalyEvents.id });
      if (!updated) return null;
      return mapAnomalyRow(tx, input.anomalyId, false);
    },
    async setAssessmentFieldVerified(input) {
      const updated = await tx
        .update(waterLossAssessments)
        .set({ isFieldVerified: input.isFieldVerified })
        .where(
          and(
            eq(waterLossAssessments.anomalyId, input.anomalyId),
            eq(waterLossAssessments.causeCategory, input.causeCategory),
          ),
        )
        .returning();
      return updated.map((a) => ({
        id: a.id,
        anomalyId: a.anomalyId!,
        zoneId: a.zoneId,
        causeCategory: a.causeCategory,
        probabilityPct: Number(a.probabilityPct),
        calculationBasis: a.calculationBasis,
        evidenceSummary: a.evidenceSummary,
        isFieldVerified: a.isFieldVerified,
        dataOrigin: a.dataOrigin,
        batchId: a.batchId,
        createdAt: a.createdAt.toISOString(),
      }));
    },
    async replaceAssessments(input) {
      const [updatedAnomaly] = await tx
        .update(anomalyEvents)
        .set({
          explanationFactorsJson: input.explanationFactorsJson,
          rowVersion: sql`${anomalyEvents.rowVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(anomalyEvents.id, input.anomalyId),
            eq(anomalyEvents.rowVersion, input.expectedRowVersion),
          ),
        )
        .returning({ id: anomalyEvents.id });

      if (!updatedAnomaly) {
        return { previousAssessments: [], assessments: [], updatedAnomaly: null };
      }

      // Capture complete prior assessment rows before replacing so immutable audit history preserves them
      const priorRows = await tx
        .select()
        .from(waterLossAssessments)
        .where(eq(waterLossAssessments.anomalyId, input.anomalyId))
        .orderBy(desc(waterLossAssessments.probabilityPct));
      const previousAssessments: StoredAssessmentRecord[] = priorRows.map((a) => ({
        id: a.id,
        anomalyId: a.anomalyId!,
        zoneId: a.zoneId,
        causeCategory: a.causeCategory,
        probabilityPct: Number(a.probabilityPct),
        calculationBasis: a.calculationBasis,
        evidenceSummary: a.evidenceSummary,
        isFieldVerified: a.isFieldVerified,
        dataOrigin: a.dataOrigin,
        batchId: a.batchId,
        createdAt: a.createdAt.toISOString(),
      }));

      await tx
        .delete(waterLossAssessments)
        .where(eq(waterLossAssessments.anomalyId, input.anomalyId));

      const inserted = await tx
        .insert(waterLossAssessments)
        .values(
          input.items.map((item) => ({
            anomalyId: input.anomalyId,
            zoneId: input.zoneId,
            causeCategory: item.causeCategory,
            probabilityPct: item.estimatedCauseWeightPct.toFixed(2),
            calculationBasis: 'MODEL_ESTIMATE' as const,
            evidenceSummary: item.evidenceSummary,
            isFieldVerified: false,
            dataOrigin: input.dataOrigin,
            batchId: input.batchId,
          })),
        )
        .returning();

      const full = await mapAnomalyRow(tx, input.anomalyId, false);
      return {
        previousAssessments,
        assessments: inserted.map((a) => ({
          id: a.id,
          anomalyId: a.anomalyId!,
          zoneId: a.zoneId,
          causeCategory: a.causeCategory,
          probabilityPct: Number(a.probabilityPct),
          calculationBasis: a.calculationBasis,
          evidenceSummary: a.evidenceSummary,
          isFieldVerified: a.isFieldVerified,
          dataOrigin: a.dataOrigin,
          batchId: a.batchId,
          createdAt: a.createdAt.toISOString(),
        })),
        updatedAnomaly: full,
      };
    },
    async createOpenInspectionFromAnomaly(input) {
      return createInspectionWorkOrderFromAnomaly(tx, input);
    },
    async appendAudit(input) {
      const inserted = await appendAuditLog(tx, input);
      return {
        id: inserted.id,
        action: inserted.action,
        actorUserId: inserted.actorUserId ?? null,
        actorRoleSnapshot: inserted.actorRoleSnapshot ?? null,
        resourceType: inserted.resourceType,
        resourceId: inserted.resourceId ?? null,
        outcome: inserted.outcome,
        occurredAt: inserted.occurredAt.toISOString(),
        metadataJson: inserted.metadataJson ?? {},
      };
    },
  };
}

export function createDatabaseLeakageIntelligenceStore(
  getDbFn: () => NeerguardDatabase,
  withTxFn: <T>(fn: (tx: DbOrTx) => Promise<T>) => Promise<T>,
): LeakageIntelligenceStore {
  return {
    isConfigured: true,

    async loadDataset(scope, filters) {
      try {
        const db = getDbFn();
        const scopeCond = buildScopeCondition(scope);
        const zoneConds = [];
        if (scopeCond) zoneConds.push(scopeCond);
        if (filters?.zoneId) zoneConds.push(eq(distributionZones.id, filters.zoneId));
        if (filters?.districtId) zoneConds.push(eq(distributionZones.districtId, filters.districtId));

        const zoneRows = await db
          .select({
            id: distributionZones.id,
            code: distributionZones.code,
            nameEn: distributionZones.nameEn,
            nameTa: distributionZones.nameTa,
            districtId: distributionZones.districtId,
            districtCode: districts.code,
            districtNameEn: districts.nameEn,
            districtNameTa: districts.nameTa,
          })
          .from(distributionZones)
          .innerJoin(districts, eq(distributionZones.districtId, districts.id))
          .where(zoneConds.length > 0 ? and(...zoneConds) : undefined);

        const zoneIds = zoneRows.map((z) => z.id);
        if (zoneIds.length === 0) {
          return {
            zones: [],
            anomalies: [],
            assessments: [],
            inspections: [],
            balanceSnapshots: [],
            audits: [],
          };
        }

        const anomalyConds = [inArray(anomalyEvents.zoneId, zoneIds)];
        if (filters?.dataOrigin) {
          anomalyConds.push(eq(anomalyEvents.dataOrigin, filters.dataOrigin));
        }

        const anomalyRows = await db
          .select({
            anomaly: anomalyEvents,
            zoneCode: distributionZones.code,
            zoneNameEn: distributionZones.nameEn,
            zoneNameTa: distributionZones.nameTa,
            districtId: distributionZones.districtId,
            districtCode: districts.code,
            districtNameEn: districts.nameEn,
            districtNameTa: districts.nameTa,
            meterCode: flowMeters.meterCode,
            meterStatus: flowMeters.status,
            meterLastCalibratedAt: flowMeters.lastCalibratedAt,
            segmentCode: pipelineSegments.segmentCode,
            pipeMaterial: pipelineSegments.material,
            pipeDiameterMm: pipelineSegments.diameterMm,
            pipeLengthM: pipelineSegments.lengthM,
            pipeInstalledYear: pipelineSegments.installedYear,
            pipeConditionScore: pipelineSegments.conditionScore,
          })
          .from(anomalyEvents)
          .innerJoin(distributionZones, eq(anomalyEvents.zoneId, distributionZones.id))
          .innerJoin(districts, eq(distributionZones.districtId, districts.id))
          .leftJoin(flowMeters, eq(anomalyEvents.meterId, flowMeters.id))
          .leftJoin(pipelineSegments, eq(anomalyEvents.pipelineSegmentId, pipelineSegments.id))
          .where(and(...anomalyConds))
          .orderBy(desc(anomalyEvents.priorityScore), anomalyEvents.detectedAt);

        const anomalyIds = anomalyRows.map((r) => r.anomaly.id);

        const [assessmentRows, inspectionBundle, snapshotRows, auditRows] = await Promise.all([
          anomalyIds.length > 0
            ? db
                .select()
                .from(waterLossAssessments)
                .where(inArray(waterLossAssessments.anomalyId, anomalyIds))
                .orderBy(desc(waterLossAssessments.probabilityPct))
            : Promise.resolve([]),
          loadInspectionsBundle(db, anomalyIds),
          db
            .select()
            .from(waterBalanceSnapshots)
            .where(inArray(waterBalanceSnapshots.zoneId, zoneIds))
            .orderBy(desc(waterBalanceSnapshots.periodEnd)),
          anomalyIds.length > 0
            ? db
                .select()
                .from(auditLogs)
                .where(
                  and(
                    eq(auditLogs.resourceType, 'anomaly_events'),
                    inArray(auditLogs.resourceId, anomalyIds),
                  ),
                )
                .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
            : Promise.resolve([]),
        ]);

        return {
          zones: zoneRows,
          anomalies: anomalyRows.map((row) => ({
            id: row.anomaly.id,
            zoneId: row.anomaly.zoneId,
            zoneCode: row.zoneCode,
            zoneNameEn: row.zoneNameEn,
            zoneNameTa: row.zoneNameTa,
            districtId: row.districtId,
            districtCode: row.districtCode,
            districtNameEn: row.districtNameEn,
            districtNameTa: row.districtNameTa,
            meterId: row.anomaly.meterId ?? null,
            meterCode: row.meterCode ?? null,
            meterStatus: row.meterStatus ?? null,
            meterLastCalibratedAt: row.meterLastCalibratedAt ? String(row.meterLastCalibratedAt) : null,
            pipelineSegmentId: row.anomaly.pipelineSegmentId ?? null,
            pipelineSegmentCode: row.segmentCode ?? null,
            pipeMaterial: (row.pipeMaterial as PipeMaterialCode | null) ?? null,
            pipeDiameterMm: row.pipeDiameterMm ?? null,
            pipeLengthM: toNumberOrNull(row.pipeLengthM),
            pipeInstalledYear: row.pipeInstalledYear ?? null,
            pipeConditionScore: toNumberOrNull(row.pipeConditionScore),
            dedupKey: row.anomaly.dedupKey ?? null,
            anomalyType: row.anomaly.anomalyType,
            severity: row.anomaly.severity,
            status: row.anomaly.status,
            priorityScore: toNumberOrNull(row.anomaly.priorityScore),
            priorityBand: row.anomaly.priorityBand ?? null,
            priorityVersion: row.anomaly.priorityVersion ?? null,
            priorityFactorsJson: row.anomaly.priorityFactorsJson ?? null,
            detectedAt: row.anomaly.detectedAt.toISOString(),
            windowStart: row.anomaly.windowStart.toISOString(),
            windowEnd: row.anomaly.windowEnd.toISOString(),
            observedValue: Number(row.anomaly.observedValue),
            baselineValue: Number(row.anomaly.baselineValue),
            deviationScore: Number(row.anomaly.deviationScore),
            unit: row.anomaly.unit,
            estimatedExcessKl: toNumberOrNull(row.anomaly.estimatedExcessKl),
            calculationBasis: row.anomaly.calculationBasis,
            engineName: row.anomaly.engineName,
            engineVersion: row.anomaly.engineVersion,
            explanationFactorsJson: row.anomaly.explanationFactorsJson,
            triagedBy: row.anomaly.triagedBy ?? null,
            triagedAt: row.anomaly.triagedAt ? row.anomaly.triagedAt.toISOString() : null,
            triageNotes: row.anomaly.triageNotes ?? null,
            rowVersion: row.anomaly.rowVersion,
            updatedAt: row.anomaly.updatedAt.toISOString(),
            dataOrigin: row.anomaly.dataOrigin,
            batchId: row.anomaly.batchId,
          })),
          assessments: assessmentRows.map((a) => ({
            id: a.id,
            anomalyId: a.anomalyId!,
            zoneId: a.zoneId,
            causeCategory: a.causeCategory,
            probabilityPct: Number(a.probabilityPct),
            calculationBasis: a.calculationBasis,
            evidenceSummary: a.evidenceSummary,
            isFieldVerified: a.isFieldVerified,
            dataOrigin: a.dataOrigin,
            batchId: a.batchId,
            createdAt: a.createdAt.toISOString(),
          })),
          inspections: inspectionBundle,
          balanceSnapshots: snapshotRows.map((s) => {
            const sivKl = Number(s.systemInputVolumeKl);
            const days = Math.max(
              1,
              Math.round((Date.parse(`${s.periodEnd}T00:00:00.000Z`) - Date.parse(`${s.periodStart}T00:00:00.000Z`)) / 86_400_000) + 1,
            );
            const flags = Array.isArray(s.diagnosticFlagsJson) ? s.diagnosticFlagsJson : [];
            const residual = Number(s.estimatedResidualRealLossKl);
            const uncertainty = Number(s.uncertaintyMarginKl);
            const comp = Number(s.dataCompletenessPct);
            return {
              snapshotId: s.id,
              zoneId: s.zoneId,
              periodStart: String(s.periodStart),
              periodEnd: String(s.periodEnd),
              dataOrigin: s.dataOrigin,
              sivKl,
              sivMld: sivKl / days / 1000,
              nrwPct: toNumberOrNull(s.nrwPct),
              estimatedResidualRealLossKl: residual,
              uncertaintyMarginKl: uncertainty,
              dataCompletenessPct: comp,
              diagnosticFlags: flags,
              status: deriveBalanceSnapshotStatus({
                sivKl,
                dataCompletenessPct: comp,
                estimatedResidualRealLossKl: residual,
                uncertaintyMarginKl: uncertainty,
                diagnosticFlags: flags,
              }),
            };
          }),
          audits: auditRows.map((r) => ({
            id: r.id,
            action: r.action,
            actorUserId: r.actorUserId ?? null,
            actorRoleSnapshot: r.actorRoleSnapshot ?? null,
            resourceType: r.resourceType,
            resourceId: r.resourceId ?? null,
            outcome: r.outcome,
            occurredAt: r.occurredAt.toISOString(),
            metadataJson: r.metadataJson ?? {},
          })),
        };
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to load leakage intelligence dataset');
      }
    },

    async findAnomalyById(scope, anomalyId) {
      try {
        const db = getDbFn();
        const anomaly = await mapAnomalyRow(db, anomalyId, false);
        if (!anomaly) return null;

        const allowed =
          scope.hasStatewideRead ||
          scope.zoneIds.includes(anomaly.zoneId) ||
          scope.districtIds.includes(anomaly.districtId);
        if (!allowed) {
          return null;
        }

        const [assessmentRows, inspBundle, snapRows, auditRows] = await Promise.all([
          db
            .select()
            .from(waterLossAssessments)
            .where(eq(waterLossAssessments.anomalyId, anomalyId))
            .orderBy(desc(waterLossAssessments.probabilityPct)),
          loadInspectionsBundle(db, [anomalyId]),
          db
            .select()
            .from(waterBalanceSnapshots)
            .where(
              and(
                eq(waterBalanceSnapshots.zoneId, anomaly.zoneId),
                eq(waterBalanceSnapshots.dataOrigin, anomaly.dataOrigin),
              ),
            )
            .orderBy(desc(waterBalanceSnapshots.periodEnd))
            .limit(10),
          db
            .select()
            .from(auditLogs)
            .where(
              and(
                eq(auditLogs.resourceType, 'anomaly_events'),
                eq(auditLogs.resourceId, anomalyId),
              ),
            )
            .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id)),
        ]);

        return {
          anomaly,
          assessments: assessmentRows.map((a) => ({
            id: a.id,
            anomalyId: a.anomalyId!,
            zoneId: a.zoneId,
            causeCategory: a.causeCategory,
            probabilityPct: Number(a.probabilityPct),
            calculationBasis: a.calculationBasis,
            evidenceSummary: a.evidenceSummary,
            isFieldVerified: a.isFieldVerified,
            dataOrigin: a.dataOrigin,
            batchId: a.batchId,
            createdAt: a.createdAt.toISOString(),
          })),
          inspections: inspBundle,
          balanceSnapshots: snapRows.map((s) => {
            const sivKl = Number(s.systemInputVolumeKl);
            const days = Math.max(
              1,
              Math.round((Date.parse(`${s.periodEnd}T00:00:00.000Z`) - Date.parse(`${s.periodStart}T00:00:00.000Z`)) / 86_400_000) + 1,
            );
            const flags = Array.isArray(s.diagnosticFlagsJson) ? s.diagnosticFlagsJson : [];
            const residual = Number(s.estimatedResidualRealLossKl);
            const uncertainty = Number(s.uncertaintyMarginKl);
            const comp = Number(s.dataCompletenessPct);
            return {
              snapshotId: s.id,
              zoneId: s.zoneId,
              periodStart: String(s.periodStart),
              periodEnd: String(s.periodEnd),
              dataOrigin: s.dataOrigin,
              sivKl,
              sivMld: sivKl / days / 1000,
              nrwPct: toNumberOrNull(s.nrwPct),
              estimatedResidualRealLossKl: residual,
              uncertaintyMarginKl: uncertainty,
              dataCompletenessPct: comp,
              diagnosticFlags: flags,
              status: deriveBalanceSnapshotStatus({
                sivKl,
                dataCompletenessPct: comp,
                estimatedResidualRealLossKl: residual,
                uncertaintyMarginKl: uncertainty,
                diagnosticFlags: flags,
              }),
            };
          }),
          audits: auditRows.map((r) => ({
            id: r.id,
            action: r.action,
            actorUserId: r.actorUserId ?? null,
            actorRoleSnapshot: r.actorRoleSnapshot ?? null,
            resourceType: r.resourceType,
            resourceId: r.resourceId ?? null,
            outcome: r.outcome,
            occurredAt: r.occurredAt.toISOString(),
            metadataJson: r.metadataJson ?? {},
          })),
        };
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to load leakage case dossier');
      }
    },

    async resolveProvenanceBatchIdForOrigin(zoneId, dataOrigin) {
      try {
        const db = getDbFn();
        // Prefer the zone's own batch only when its dataOrigin strictly matches the signal origin
        const [zoneBatch] = await db
          .select({
            batchId: dataProvenanceBatches.id,
            batchOrigin: dataProvenanceBatches.dataOrigin,
          })
          .from(distributionZones)
          .innerJoin(dataProvenanceBatches, eq(distributionZones.batchId, dataProvenanceBatches.id))
          .where(eq(distributionZones.id, zoneId))
          .limit(1);

        if (zoneBatch && zoneBatch.batchOrigin === dataOrigin) {
          return zoneBatch.batchId;
        }

        const [originBatch] = await db
          .select({ id: dataProvenanceBatches.id })
          .from(dataProvenanceBatches)
          .where(eq(dataProvenanceBatches.dataOrigin, dataOrigin))
          .orderBy(desc(dataProvenanceBatches.createdAt))
          .limit(1);

        return originBatch?.id ?? null;
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to resolve provenance batch identifier for data origin');
      }
    },

    async ingestSignals(zoneIdsSorted, items, audit) {
      try {
        return await withTxFn(async (tx) => {
          // Level 1: Domain advisory locks sorted ascending by zoneId
          for (const zId of [...zoneIdsSorted].sort()) {
            await acquireDomainAdvisoryLock(tx, `neerguard:leakage_ingest:${zId}`);
          }

          const insertedIds: string[] = [];
          let skippedDuplicateCount = 0;

          for (const item of items) {
            const [inserted] = await tx
              .insert(anomalyEvents)
              .values({
                zoneId: item.zoneId,
                pipelineSegmentId: item.pipelineSegmentId,
                meterId: item.meterId,
                dedupKey: item.dedupKey,
                anomalyType: item.anomalyType,
                severity: item.severity,
                status: 'NEW',
                priorityScore: item.priorityScore.toFixed(2),
                priorityBand: item.priorityBand,
                priorityVersion: item.priorityVersion,
                priorityFactorsJson: item.priorityFactorsJson as unknown as Record<string, unknown>,
                detectedAt: item.detectedAt,
                windowStart: item.windowStart,
                windowEnd: item.windowEnd,
                observedValue: item.observedValue.toFixed(4),
                baselineValue: item.baselineValue.toFixed(4),
                deviationScore: item.deviationScore.toFixed(4),
                unit: item.unit,
                estimatedExcessKl: item.estimatedExcessKl !== null ? item.estimatedExcessKl.toFixed(3) : null,
                calculationBasis: 'MODEL_ESTIMATE',
                engineName: item.engineName,
                engineVersion: item.engineVersion,
                explanationFactorsJson: item.explanationFactorsJson,
                rowVersion: 1,
                dataOrigin: item.dataOrigin,
                batchId: item.batchId,
              })
              .onConflictDoNothing({ target: anomalyEvents.dedupKey })
              .returning({ id: anomalyEvents.id });

            if (!inserted) {
              skippedDuplicateCount += 1;
              continue;
            }

            insertedIds.push(inserted.id);

            if (item.initialAssessments.length > 0) {
              await tx
                .insert(waterLossAssessments)
                .values(
                  item.initialAssessments.map((w) => ({
                    anomalyId: inserted.id,
                    zoneId: item.zoneId,
                    causeCategory: w.causeCategory,
                    probabilityPct: w.estimatedCauseWeightPct.toFixed(2),
                    calculationBasis: 'MODEL_ESTIMATE' as const,
                    evidenceSummary: w.evidenceSummary,
                    isFieldVerified: false,
                    dataOrigin: item.dataOrigin,
                    batchId: item.batchId,
                  })),
                )
                .onConflictDoNothing();
            }
          }

          // Level 3: Append audit log last
          await appendAuditLog(tx, {
            actorUserId: audit.actorUserId,
            actorRoleSnapshot: audit.actorRoleSnapshot,
            action: 'LEAKAGE_SIGNALS_INGESTED',
            resourceType: 'anomaly_events',
            resourceId: zoneIdsSorted[0] ?? null,
            outcome: 'ALLOW',
            requestId: audit.requestId,
            ipAddress: audit.ipAddress,
            metadataJson: {
              zoneIds: [...zoneIdsSorted],
              periodStart: audit.periodStart,
              periodEnd: audit.periodEnd,
              evaluatedCount: audit.evaluatedCount,
              excludedFlowDecreaseCount: audit.excludedFlowDecreaseCount,
              insertedCount: insertedIds.length,
              skippedDuplicateCount,
            },
          });

          return { insertedIds, skippedDuplicateCount };
        });
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to ingest leakage anomaly signals');
      }
    },

    async withTransaction<T>(fn: (tx: LeakageTransactionContext) => Promise<T>): Promise<T> {
      try {
        return await withTxFn(async (tx) => fn(createTxContext(tx)));
      } catch (error) {
        if (error instanceof Error && error.name === 'AppError') {
          throw error;
        }
        throw wrapDatabaseError(error, 'Leakage intelligence transaction failed');
      }
    },

    async appendAudit(input) {
      const db = getDbFn();
      const inserted = await appendAuditLog(db, input);
      return {
        id: inserted.id,
        action: inserted.action,
        actorUserId: inserted.actorUserId ?? null,
        actorRoleSnapshot: inserted.actorRoleSnapshot ?? null,
        resourceType: inserted.resourceType,
        resourceId: inserted.resourceId ?? null,
        outcome: inserted.outcome,
        occurredAt: inserted.occurredAt.toISOString(),
        metadataJson: inserted.metadataJson ?? {},
      };
    },
  };
}

import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../shared/permissions.ts';
import type {
  IngestAnomalyInsert,
  LeakageDataset,
  LeakageIntelligenceStore,
  LeakageTransactionContext,
  StoredAnomalyRecord,
  StoredAssessmentRecord,
  StoredAuditRecord,
  StoredInspectionRecord,
} from '../../server/db/repositories/leakage-intelligence.repository.ts';
import { LeakageIntelligenceService } from '../../server/services/leakage-intelligence.service.ts';
import type { WaterIntelligenceService } from '../../server/services/water-intelligence.service.ts';

const DIST_A = '11111111-1111-4111-8111-111111111111';
const ZONE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BATCH_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ANOM_1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const INSP_1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const OBS_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const OBS_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
const OBS_C = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3';
const ENG_ID = '99999999-9999-4999-8999-999999999991';

function createInMemoryLeakageStore(seed?: {
  anomalies?: StoredAnomalyRecord[];
  assessments?: StoredAssessmentRecord[];
  inspections?: StoredInspectionRecord[];
  audits?: StoredAuditRecord[];
  batchesByZoneAndOrigin?: Record<string, string | null>;
}) {
  const dataset: LeakageDataset = {
    zones: [
      {
        id: ZONE_A,
        code: 'DMA-CHE-01',
        nameEn: 'Royapuram North',
        nameTa: 'ராயபுரம் வடக்கு',
        districtId: DIST_A,
        districtCode: 'TN-CHE',
        districtNameEn: 'Chennai',
        districtNameTa: 'சென்னை',
      },
    ],
    anomalies: seed?.anomalies ? [...seed.anomalies] : [],
    assessments: seed?.assessments ? [...seed.assessments] : [],
    inspections: seed?.inspections ? [...seed.inspections] : [],
    balanceSnapshots: [
      {
        snapshotId: 'snap-1',
        zoneId: ZONE_A,
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        dataOrigin: 'SYNTHETIC_DEMO',
        sivKl: 60000,
        sivMld: 2.0,
        nrwPct: 32,
        estimatedResidualRealLossKl: 120,
        uncertaintyMarginKl: 60,
        dataCompletenessPct: 95,
        diagnosticFlags: ['RESIDUAL_EXCEEDS_UNCERTAINTY'],
        status: 'RESIDUAL_EXCEEDS_UNCERTAINTY',
      },
    ],
    audits: seed?.audits ? [...seed.audits] : [],
  };

  const lockCalls: { anomalyId: string; lockOptions: unknown }[] = [];
  let auditCounter = 1;
  let inspCounter = 10;

  const cloneDataset = (): LeakageDataset => ({
    zones: structuredClone(dataset.zones),
    anomalies: structuredClone(dataset.anomalies),
    assessments: structuredClone(dataset.assessments),
    inspections: dataset.inspections.map((i) => ({
      ...structuredClone({ ...i, observationMeta: undefined }),
      observationMeta: new Map(i.observationMeta),
    })),
    balanceSnapshots: structuredClone(dataset.balanceSnapshots),
    audits: structuredClone(dataset.audits),
  });

  const restoreDataset = (snapshot: LeakageDataset) => {
    dataset.zones = snapshot.zones;
    dataset.anomalies = snapshot.anomalies;
    dataset.assessments = snapshot.assessments;
    dataset.inspections = snapshot.inspections;
    dataset.balanceSnapshots = snapshot.balanceSnapshots;
    dataset.audits = snapshot.audits;
  };

  const makeTx = (): LeakageTransactionContext => ({
    async acquireAdvisoryLock() {},
    async lockAnomalyForUpdate(id) {
      return dataset.anomalies.find((a) => a.id === id) ?? null;
    },
    async loadInspectionsForAnomaly(id, lockOptions) {
      lockCalls.push({ anomalyId: id, lockOptions });
      return dataset.inspections.filter((i) => i.anomalyId === id);
    },
    async loadAssessmentsForAnomaly(id) {
      return dataset.assessments.filter((a) => a.anomalyId === id);
    },
    async loadAuditsForAnomaly(id) {
      return dataset.audits.filter((a) => a.resourceType === 'anomaly_events' && a.resourceId === id);
    },
    async updateAnomalyTriage(input) {
      const idx = dataset.anomalies.findIndex(
        (a) => a.id === input.anomalyId && a.rowVersion === input.expectedRowVersion,
      );
      if (idx === -1) return null;
      const updated: StoredAnomalyRecord = {
        ...dataset.anomalies[idx],
        status: input.status,
        triagedBy: input.triagedBy,
        triagedAt: new Date().toISOString(),
        triageNotes: input.triageNotes,
        rowVersion: dataset.anomalies[idx].rowVersion + 1,
        updatedAt: new Date().toISOString(),
        ...(input.explanationFactorsJson ? { explanationFactorsJson: input.explanationFactorsJson } : {}),
      };
      dataset.anomalies[idx] = updated;
      return updated;
    },
    async updateAnomalyPriority(input) {
      const idx = dataset.anomalies.findIndex(
        (a) => a.id === input.anomalyId && a.rowVersion === input.expectedRowVersion,
      );
      if (idx === -1) return null;
      const updated: StoredAnomalyRecord = {
        ...dataset.anomalies[idx],
        priorityScore: input.priorityScore,
        priorityBand: input.priorityBand,
        priorityVersion: input.priorityVersion,
        priorityFactorsJson: input.priorityFactorsJson as unknown as Record<string, unknown>,
        rowVersion: dataset.anomalies[idx].rowVersion + 1,
        updatedAt: new Date().toISOString(),
      };
      dataset.anomalies[idx] = updated;
      return updated;
    },
    async setAssessmentFieldVerified(input) {
      const updatedRows: StoredAssessmentRecord[] = [];
      dataset.assessments = dataset.assessments.map((a) => {
        if (a.anomalyId === input.anomalyId && a.causeCategory === input.causeCategory) {
          const next: StoredAssessmentRecord = { ...a, isFieldVerified: input.isFieldVerified };
          updatedRows.push(next);
          return next;
        }
        return a;
      });
      return updatedRows;
    },
    async replaceAssessments(input) {
      const idx = dataset.anomalies.findIndex(
        (a) => a.id === input.anomalyId && a.rowVersion === input.expectedRowVersion,
      );
      if (idx === -1) return { previousAssessments: [], assessments: [], updatedAnomaly: null };
      const previousAssessments = dataset.assessments
        .filter((a) => a.anomalyId === input.anomalyId)
        .map((a) => ({ ...a }));
      const updated: StoredAnomalyRecord = {
        ...dataset.anomalies[idx],
        explanationFactorsJson: input.explanationFactorsJson,
        rowVersion: dataset.anomalies[idx].rowVersion + 1,
        updatedAt: new Date().toISOString(),
      };
      dataset.anomalies[idx] = updated;
      dataset.assessments = dataset.assessments.filter((a) => a.anomalyId !== input.anomalyId);
      const inserted = input.items.map((item, i) => ({
        id: `asmt-${input.anomalyId}-${i}`,
        anomalyId: input.anomalyId,
        zoneId: input.zoneId,
        causeCategory: item.causeCategory,
        probabilityPct: item.estimatedCauseWeightPct,
        calculationBasis: 'MODEL_ESTIMATE' as const,
        evidenceSummary: item.evidenceSummary,
        isFieldVerified: false,
        dataOrigin: input.dataOrigin,
        batchId: input.batchId,
        createdAt: new Date().toISOString(),
      }));
      dataset.assessments.push(...inserted);
      return { previousAssessments, assessments: inserted, updatedAnomaly: updated };
    },
    async createOpenInspectionFromAnomaly(input) {
      inspCounter += 1;
      const id = `dddddddd-dddd-4ddd-8ddd-dddddddddd${inspCounter}`;
      const createdAt = new Date().toISOString();
      const record: StoredInspectionRecord = {
        id,
        workOrderCode: `WO-LI-TEST-${inspCounter}`,
        zoneId: input.zoneId,
        pipelineSegmentId: input.pipelineSegmentId,
        anomalyId: input.anomalyId,
        title: input.title,
        description: input.description,
        priority: input.priority,
        status: 'OPEN',
        assignedTo: null,
        dueAt: input.dueAt ? input.dueAt.toISOString() : null,
        rowVersion: 1,
        createdAt,
        updatedAt: createdAt,
        observations: [],
        observationMeta: new Map(),
        repairs: [],
        verifications: [],
      };
      dataset.inspections.push(record);
      return {
        id,
        workOrderCode: record.workOrderCode,
        status: 'OPEN',
        priority: input.priority,
        rowVersion: 1,
        createdAt: new Date(createdAt),
      };
    },
    async appendAudit(input) {
      auditCounter += 1;
      const rec: StoredAuditRecord = {
        id: `77777777-7777-4777-8777-${String(auditCounter).padStart(12, '0')}`,
        action: input.action,
        actorUserId: input.actorUserId,
        actorRoleSnapshot: input.actorRoleSnapshot,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        outcome: input.outcome,
        occurredAt: new Date(Date.now() + auditCounter * 1000).toISOString(),
        metadataJson: input.metadataJson,
      };
      dataset.audits.push(rec);
      return rec;
    },
  });

  const store: LeakageIntelligenceStore = {
    isConfigured: true,
    async loadDataset() {
      return dataset;
    },
    async findAnomalyById(_scope, id) {
      const anomaly = dataset.anomalies.find((a) => a.id === id);
      if (!anomaly) return null;
      return {
        anomaly,
        assessments: dataset.assessments.filter((a) => a.anomalyId === id),
        inspections: dataset.inspections.filter((i) => i.anomalyId === id),
        balanceSnapshots: dataset.balanceSnapshots.filter((b) => b.zoneId === anomaly.zoneId),
        audits: dataset.audits.filter((a) => a.resourceType === 'anomaly_events' && a.resourceId === id),
      };
    },
    async resolveProvenanceBatchIdForOrigin(zoneId, dataOrigin) {
      const key = `${zoneId}:${dataOrigin}`;
      if (seed?.batchesByZoneAndOrigin && key in seed.batchesByZoneAndOrigin) {
        return seed.batchesByZoneAndOrigin[key];
      }
      return dataOrigin === 'SYNTHETIC_DEMO' ? BATCH_A : null;
    },
    async ingestSignals(_zones, items: readonly IngestAnomalyInsert[], audit) {
      const existingKeys = new Set(dataset.anomalies.map((a) => a.dedupKey));
      const insertedIds: string[] = [];
      let skippedDuplicateCount = 0;

      for (const item of items) {
        if (existingKeys.has(item.dedupKey)) {
          skippedDuplicateCount += 1;
          continue;
        }
        const id = `cccccccc-cccc-4ccc-8ccc-${String(dataset.anomalies.length + 1).padStart(12, '0')}`;
        existingKeys.add(item.dedupKey);
        dataset.anomalies.push({
          id,
          zoneId: item.zoneId,
          zoneCode: 'DMA-CHE-01',
          zoneNameEn: 'Royapuram North',
          zoneNameTa: 'ராயபுரம் வடக்கு',
          districtId: DIST_A,
          districtCode: 'TN-CHE',
          districtNameEn: 'Chennai',
          districtNameTa: 'சென்னை',
          meterId: item.meterId,
          meterCode: 'FM-01',
          meterStatus: 'ACTIVE',
          meterLastCalibratedAt: null,
          pipelineSegmentId: item.pipelineSegmentId,
          pipelineSegmentCode: null,
          pipeMaterial: null,
          pipeDiameterMm: null,
          pipeLengthM: null,
          pipeInstalledYear: null,
          pipeConditionScore: null,
          dedupKey: item.dedupKey,
          anomalyType: item.anomalyType,
          severity: item.severity,
          status: 'NEW',
          priorityScore: item.priorityScore,
          priorityBand: item.priorityBand,
          priorityVersion: item.priorityVersion,
          priorityFactorsJson: item.priorityFactorsJson as unknown as Record<string, unknown>,
          detectedAt: item.detectedAt.toISOString(),
          windowStart: item.windowStart.toISOString(),
          windowEnd: item.windowEnd.toISOString(),
          observedValue: item.observedValue,
          baselineValue: item.baselineValue,
          deviationScore: item.deviationScore,
          unit: item.unit,
          estimatedExcessKl: item.estimatedExcessKl,
          calculationBasis: 'MODEL_ESTIMATE',
          engineName: item.engineName,
          engineVersion: item.engineVersion,
          explanationFactorsJson: item.explanationFactorsJson,
          triagedBy: null,
          triagedAt: null,
          triageNotes: null,
          rowVersion: 1,
          updatedAt: new Date().toISOString(),
          dataOrigin: item.dataOrigin,
          batchId: item.batchId,
        });
        insertedIds.push(id);
      }

      auditCounter += 1;
      dataset.audits.push({
        id: `77777777-7777-4777-8777-${String(auditCounter).padStart(12, '0')}`,
        action: 'LEAKAGE_SIGNALS_INGESTED',
        actorUserId: audit.actorUserId,
        actorRoleSnapshot: audit.actorRoleSnapshot,
        resourceType: 'anomaly_events',
        resourceId: insertedIds[0] ?? null,
        outcome: 'ALLOW',
        occurredAt: new Date().toISOString(),
        metadataJson: { insertedCount: insertedIds.length, skippedDuplicateCount },
      });

      return { insertedIds, skippedDuplicateCount };
    },
    async withTransaction(fn) {
      const snapshot = cloneDataset();
      try {
        return await fn(makeTx());
      } catch (err) {
        restoreDataset(snapshot);
        throw err;
      }
    },
    async appendAudit(input) {
      auditCounter += 1;
      const rec: StoredAuditRecord = {
        id: `77777777-7777-4777-8777-${String(auditCounter).padStart(12, '0')}`,
        action: input.action,
        actorUserId: input.actorUserId,
        actorRoleSnapshot: input.actorRoleSnapshot,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        outcome: input.outcome,
        occurredAt: new Date().toISOString(),
        metadataJson: input.metadataJson,
      };
      dataset.audits.push(rec);
      return rec;
    },
  };

  return { store, dataset, lockCalls };
}

const SCOPE: AccessScope = {
  districtIds: [DIST_A],
  zoneIds: [ZONE_A],
  hasStatewideRead: false,
};

function makeBaseAnomaly(overrides: Partial<StoredAnomalyRecord> = {}): StoredAnomalyRecord {
  return {
    id: ANOM_1,
    zoneId: ZONE_A,
    zoneCode: 'DMA-CHE-01',
    zoneNameEn: 'Royapuram North',
    zoneNameTa: 'ராயபுரம் வடக்கு',
    districtId: DIST_A,
    districtCode: 'TN-CHE',
    districtNameEn: 'Chennai',
    districtNameTa: 'சென்னை',
    meterId: 'mtr-1',
    meterCode: 'FM-CHE-01',
    meterStatus: 'ACTIVE',
    meterLastCalibratedAt: '2026-06-01',
    pipelineSegmentId: 'pipe-1',
    pipelineSegmentCode: 'PS-CHE-01',
    pipeMaterial: 'CI',
    pipeDiameterMm: 200,
    pipeLengthM: 420,
    pipeInstalledYear: 2004,
    pipeConditionScore: 48,
    dedupKey: 'wi-seed-1',
    anomalyType: 'NIGHT_FLOW_SPIKE',
    severity: 'HIGH',
    status: 'NEW',
    priorityScore: 72.5,
    priorityBand: 'HIGH',
    priorityVersion: 'LI-PRIORITY-1.0.0',
    priorityFactorsJson: null,
    detectedAt: '2026-11-20T03:00:00.000Z',
    windowStart: '2026-11-18T19:30:00.000Z',
    windowEnd: '2026-11-20T03:00:00.000Z',
    observedValue: 18.2,
    baselineValue: 11.4,
    deviationScore: 59.65,
    unit: 'L/s',
    estimatedExcessKl: 140,
    calculationBasis: 'MODEL_ESTIMATE',
    engineName: 'neerguard-wi-rules',
    engineVersion: 'WI-RULES-1.2.0',
    explanationFactorsJson: { zScore: 3.4, deltaPct: 59.65, corroboratedSignals: ['PRESSURE_DROP'] },
    triagedBy: null,
    triagedAt: null,
    triageNotes: null,
    rowVersion: 1,
    updatedAt: '2026-11-20T03:00:00.000Z',
    dataOrigin: 'SYNTHETIC_DEMO',
    batchId: BATCH_A,
    ...overrides,
  };
}

describe('LeakageIntelligenceService lifecycle & integrity guards', () => {
  it('excludes FLOW_DECREASE during ingestion and deduplicates repeated ingest calls', async () => {
    const { store } = createInMemoryLeakageStore();
    const mockWi = {
      async getAnomalies() {
        return {
          evaluatedSignals: [
            {
              dedupKey: 'wi-nfs-01',
              zoneId: ZONE_A,
              zoneCode: 'DMA-CHE-01',
              meterId: 'mtr-1',
              meterCode: 'FM-01',
              ruleType: 'NIGHT_FLOW_SPIKE',
              persistedAnomalyType: 'NIGHT_FLOW_SPIKE',
              severity: 'HIGH',
              confidenceScore: 80,
              confidenceBand: 'HIGH',
              status: 'NEW',
              isConfirmedLeak: false,
              observationWindowStart: '2026-11-18T19:30:00.000Z',
              observationWindowEnd: '2026-11-20T03:00:00.000Z',
              baselineWindowStart: null,
              baselineWindowEnd: null,
              observedValue: 18,
              baselineValue: 10,
              deltaPct: 80,
              zScore: 3.5,
              unit: 'L/s',
              engineName: 'neerguard-wi-rules',
              engineVersion: 'WI-RULES-1.2.0',
              corroboratedSignals: [],
              sensorCalibrationWarning: false,
              diagnosticNotes: [],
              calculationBasis: 'MODEL_ESTIMATE',
              dataOrigin: 'SYNTHETIC_DEMO',
            },
            {
              dedupKey: 'wi-fd-01',
              zoneId: ZONE_A,
              zoneCode: 'DMA-CHE-01',
              meterId: 'mtr-1',
              meterCode: 'FM-01',
              ruleType: 'FLOW_DECREASE',
              persistedAnomalyType: null,
              severity: 'MEDIUM',
              confidenceScore: 70,
              confidenceBand: 'MEDIUM',
              status: 'NEW',
              isConfirmedLeak: false,
              observationWindowStart: '2026-11-18T19:30:00.000Z',
              observationWindowEnd: '2026-11-20T03:00:00.000Z',
              baselineWindowStart: null,
              baselineWindowEnd: null,
              observedValue: 4,
              baselineValue: 10,
              deltaPct: -60,
              zScore: -3.2,
              unit: 'L/s',
              engineName: 'neerguard-wi-rules',
              engineVersion: 'WI-RULES-1.2.0',
              corroboratedSignals: [],
              sensorCalibrationWarning: false,
              diagnosticNotes: [],
              calculationBasis: 'MODEL_ESTIMATE',
              dataOrigin: 'SYNTHETIC_DEMO',
            },
          ],
          contextWarnings: [],
        };
      },
    } as unknown as WaterIntelligenceService;

    const service = new LeakageIntelligenceService(store, mockWi);

    const first = await service.ingestSignals({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'r1',
      ipAddress: null,
      input: { zoneIds: [ZONE_A], periodStart: '2026-11-01', periodEnd: '2026-11-30' },
    });
    expect(first.evaluatedCount).toBe(2);
    expect(first.excludedFlowDecreaseCount).toBe(1);
    expect(first.insertedCount).toBe(1);
    expect(first.skippedDuplicateCount).toBe(0);

    const second = await service.ingestSignals({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'r2',
      ipAddress: null,
      input: { zoneIds: [ZONE_A], periodStart: '2026-11-01', periodEnd: '2026-11-30' },
    });
    expect(second.insertedCount).toBe(0);
    expect(second.skippedDuplicateCount).toBe(1);
  });

  it('enforces full escalate -> confirm -> conflict -> reaffirm/resolve -> overturn guards', async () => {
    const { store, dataset } = createInMemoryLeakageStore({
      anomalies: [makeBaseAnomaly()],
      assessments: [
        {
          id: 'a-1',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'PHYSICAL_LEAKAGE',
          probabilityPct: 60,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Initial heuristic.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
        {
          id: 'a-2',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'METER_INACCURACY',
          probabilityPct: 40,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Initial heuristic.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
      ],
    });
    const service = new LeakageIntelligenceService(store);

    // 1. Move NEW -> UNDER_REVIEW
    const underReview = await service.triageCase({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-1',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: { targetStatus: 'UNDER_REVIEW', expectedRowVersion: 1, note: 'Begin triage.' },
    });
    expect(underReview.caseItem.status).toBe('UNDER_REVIEW');
    expect(underReview.caseItem.rowVersion).toBe(2);

    // 2. Escalate creates minimal OPEN inspection
    const escalated = await service.escalateCase({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-2',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: { expectedRowVersion: 2, title: 'Inspect Royapuram feeder main' },
    });
    expect(escalated.caseItem.status).toBe('ESCALATED_TO_INSPECTION');
    expect(escalated.activeInspection?.status).toBe('OPEN');
    expect(escalated.activeInspection?.assignedTo).toBeNull();

    // 3. Returning to UNDER_REVIEW while active inspection OPEN must fail with PRIOR_INSPECTION_MUST_CLOSE
    await expect(
      service.triageCase({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'req-3',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: { targetStatus: 'UNDER_REVIEW', expectedRowVersion: 3, note: 'Try reopen prematurely.' },
      }),
    ).rejects.toMatchObject({ code: 'PRIOR_INSPECTION_MUST_CLOSE', statusCode: 409 });

    // 4. Duplicate escalation must fail with ACTIVE_INSPECTION_EXISTS
    await expect(
      service.escalateCase({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'req-4',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: { expectedRowVersion: 3, title: 'Duplicate escalation' },
      }),
    ).rejects.toMatchObject({ code: 'ACTIVE_INSPECTION_EXISTS', statusCode: 409 });

    // 5. Simulate Stage 10 recording field confirmation Observation A
    dataset.inspections[0].status = 'CONFIRMED_LEAK';
    dataset.inspections[0].observations.push({
      id: OBS_A,
      inspectionId: dataset.inspections[0].id,
      observedCause: 'PHYSICAL_LEAKAGE',
      notes: 'Active joint leak confirmed visually.',
      estimatedLeakLps: 2.1,
      serverReceivedAt: '2026-11-21T08:00:00.000Z',
      clientRecordedAt: '2026-11-21T07:55:00.000Z',
      syncSource: 'ONLINE',
    });

    // Confirm leakage referencing Observation A
    const confirmed = await service.triageCase({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-5',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        targetStatus: 'CONFIRMED_LEAK',
        expectedRowVersion: 3,
        confirmedObservationId: OBS_A,
        note: 'Verified from field Observation A.',
      },
    });
    expect(confirmed.caseItem.status).toBe('CONFIRMED_LEAK');
    expect(confirmed.conflicts.activeConfirmationAuditId).toBeTruthy();

    // 6. Simulate contradicting Observation B arriving AFTER confirmation
    dataset.inspections[0].observations.push({
      id: OBS_B,
      inspectionId: dataset.inspections[0].id,
      observedCause: 'METER_INACCURACY',
      notes: 'Secondary crew suspects meter drift.',
      estimatedLeakLps: null,
      serverReceivedAt: '2026-11-21T10:00:00.000Z',
      clientRecordedAt: null,
      syncSource: 'OFFLINE_SYNC',
    });
    dataset.inspections[0].status = 'VERIFIED';
    dataset.inspections[0].verifications.push({
      id: 'ver-1',
      outcome: 'APPROVED',
      reviewNotes: 'Repair check submitted.',
      submittedAt: '2026-11-21T11:00:00.000Z',
      reviewedAt: '2026-11-21T12:00:00.000Z',
    });

    // Reconcile logs LEAKAGE_CONFIRMATION_CONTESTED without auto-reversing CONFIRMED_LEAK
    const reconciled = await service.reconcileConflicts({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-6',
      ipAddress: null,
      input: { anomalyId: ANOM_1 },
    });
    expect(reconciled.contestedCases).toBe(1);
    expect(reconciled.newConflictEventsLogged).toBe(1);

    // Resolving while conflict unresolved must be blocked with 409 UNRESOLVED_FIELD_CONFLICT
    await expect(
      service.triageCase({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'req-7',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: { targetStatus: 'RESOLVED', expectedRowVersion: 4, note: 'Attempt early resolve.' },
      }),
    ).rejects.toMatchObject({ code: 'UNRESOLVED_FIELD_CONFLICT', statusCode: 409 });

    const dossierContested = await service.getCaseDossier(SCOPE, ANOM_1, 'ENGINEER');
    expect(dossierContested.conflicts.unresolvedConflictKeys).toHaveLength(1);
    const conflictKeyB = dossierContested.conflicts.unresolvedConflictKeys[0];

    // 7. Reaffirm confirmation resolves B
    const reaffirmed = await service.reaffirmConfirmation({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-8',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        expectedRowVersion: 4,
        confirmationAuditId: dossierContested.conflicts.activeConfirmationAuditId!,
        conflictKeysResolved: [conflictKeyB],
        rationale: 'Acoustic team re-verified joint leak alongside meter test.',
      },
    });
    expect(reaffirmed.conflicts.hasUnresolvedConflict).toBe(false);

    // 8. New contradicting observation C arrives after reaffirmation -> blocks resolve again
    dataset.inspections[0].observations.push({
      id: OBS_C,
      inspectionId: dataset.inspections[0].id,
      observedCause: 'DATA_ERROR',
      notes: 'Logger scaling glitch reported.',
      estimatedLeakLps: null,
      serverReceivedAt: '2026-11-22T09:00:00.000Z',
      clientRecordedAt: null,
      syncSource: 'ONLINE',
    });

    const dossierC = await service.getCaseDossier(SCOPE, ANOM_1, 'ENGINEER');
    expect(dossierC.conflicts.unresolvedConflictKeys).toHaveLength(1);
    const conflictKeyC = dossierC.conflicts.unresolvedConflictKeys[0];

    // 9. Overturn transitions CONFIRMED_LEAK -> UNDER_REVIEW cleanly
    const overturned = await service.overturnConfirmation({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-9',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        expectedRowVersion: 5,
        confirmationAuditId: dossierC.conflicts.activeConfirmationAuditId!,
        conflictKeysResolved: [conflictKeyC],
        targetStatus: 'UNDER_REVIEW',
        rationale: 'Overturning confirmation after telemetry scaling audit.',
      },
    });
    expect(overturned.caseItem.status).toBe('UNDER_REVIEW');
    expect(overturned.conflicts.activeConfirmationAuditId).toBeNull();
  });

  it('rejects assessment updates when locked after field verification, retains DENY audits outside rollback, and catches stale versions', async () => {
    const { store, dataset } = createInMemoryLeakageStore({
      anomalies: [makeBaseAnomaly({ id: ANOM_1, rowVersion: 2 })],
      assessments: [
        {
          id: 'a-verified',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'PHYSICAL_LEAKAGE',
          probabilityPct: 100,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Verified in field.',
          isFieldVerified: true,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
      ],
    });
    const service = new LeakageIntelligenceService(store);

    await expect(
      service.updateAssessments({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'r-stale',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: {
          expectedRowVersion: 1,
          items: [{ causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 100, evidenceSummary: 'Test.' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'STALE_VERSION', statusCode: 409 });

    await expect(
      service.updateAssessments({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'r-locked',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: {
          expectedRowVersion: 2,
          items: [{ causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 100, evidenceSummary: 'Override attempt.' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'ASSESSMENT_LOCKED_VERIFIED', statusCode: 409 });

    // Domain state untouched, DENY audit persisted outside rolled-back tx
    expect(dataset.anomalies[0].rowVersion).toBe(2);
    expect(dataset.assessments[0].evidenceSummary).toBe('Verified in field.');
    expect(
      dataset.audits.some(
        (a) =>
          a.outcome === 'DENY' &&
          a.metadataJson?.reason === 'ASSESSMENT_LOCKED_VERIFIED',
      ),
    ).toBe(true);
  });

  it('marks PHYSICAL_LEAKAGE verified on confirm, locks inspections FOR UPDATE, clears on overturn, and preserves snapshots', async () => {
    const { store, dataset, lockCalls } = createInMemoryLeakageStore({
      anomalies: [makeBaseAnomaly({ status: 'ESCALATED_TO_INSPECTION', rowVersion: 3 })],
      assessments: [
        {
          id: 'a-leak',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'PHYSICAL_LEAKAGE',
          probabilityPct: 70,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Night flow spike evidence.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
        {
          id: 'a-meter',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'METER_INACCURACY',
          probabilityPct: 30,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Secondary possibility.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
      ],
      inspections: [
        {
          id: INSP_1,
          workOrderCode: 'WO-LI-1',
          zoneId: ZONE_A,
          pipelineSegmentId: 'pipe-1',
          anomalyId: ANOM_1,
          title: 'Inspect leak',
          description: null,
          priority: 'HIGH',
          status: 'CONFIRMED_LEAK',
          assignedTo: null,
          dueAt: null,
          rowVersion: 2,
          createdAt: '2026-11-20T04:00:00.000Z',
          updatedAt: '2026-11-21T08:00:00.000Z',
          observations: [
            {
              id: OBS_A,
              inspectionId: INSP_1,
              observedCause: 'PHYSICAL_LEAKAGE',
              notes: 'Joint leak observed.',
              estimatedLeakLps: 1.9,
              serverReceivedAt: '2026-11-21T08:00:00.000Z',
              clientRecordedAt: null,
              syncSource: 'ONLINE',
            },
          ],
          observationMeta: new Map(),
          repairs: [],
          verifications: [],
        },
      ],
    });
    const service = new LeakageIntelligenceService(store);

    // Confirm leak
    await service.triageCase({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-c1',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        targetStatus: 'CONFIRMED_LEAK',
        expectedRowVersion: 3,
        confirmedObservationId: OBS_A,
        note: 'Field confirmed.',
      },
    });

    // FOR UPDATE lock requested
    expect(lockCalls.some((c) => c.anomalyId === ANOM_1 && (c.lockOptions as { forUpdate?: boolean })?.forUpdate === true)).toBe(true);

    // Only PHYSICAL_LEAKAGE marked verified
    expect(dataset.assessments.find((a) => a.causeCategory === 'PHYSICAL_LEAKAGE')?.isFieldVerified).toBe(true);
    expect(dataset.assessments.find((a) => a.causeCategory === 'METER_INACCURACY')?.isFieldVerified).toBe(false);

    const confirmAudit = dataset.audits.find((a) => a.action === 'LEAKAGE_CONFIRMED_FROM_FIELD');
    expect(confirmAudit?.metadataJson.physicalLeakageAssessmentFound).toBe(true);
    expect(confirmAudit?.metadataJson.verifiedAssessmentIds).toEqual(['a-leak']);

    // Add contesting observation B and overturn
    dataset.inspections[0].observations.push({
      id: OBS_B,
      inspectionId: INSP_1,
      observedCause: 'METER_INACCURACY',
      notes: 'Meter calibration offset discovered.',
      estimatedLeakLps: null,
      serverReceivedAt: '2026-11-21T12:00:00.000Z',
      clientRecordedAt: null,
      syncSource: 'ONLINE',
    });
    const dossier = await service.getCaseDossier(SCOPE, ANOM_1, 'ENGINEER');
    await service.overturnConfirmation({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-ov1',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        expectedRowVersion: 4,
        confirmationAuditId: confirmAudit!.id,
        conflictKeysResolved: [...dossier.conflicts.unresolvedConflictKeys],
        targetStatus: 'UNDER_REVIEW',
        rationale: 'Overturning after meter calibration audit findings.',
      },
    });

    // Verification cleared on overturn, prior snapshot preserved in audit
    expect(dataset.assessments.find((a) => a.causeCategory === 'PHYSICAL_LEAKAGE')?.isFieldVerified).toBe(false);
    const overturnAudit = dataset.audits.find((a) => a.action === 'LEAKAGE_CONFIRMATION_OVERTURNED');
    expect(overturnAudit?.metadataJson.clearedAssessmentIds).toEqual(['a-leak']);
    expect(overturnAudit?.metadataJson.priorVerifiedAssessments).toEqual([
      expect.objectContaining({ id: 'a-leak', causeCategory: 'PHYSICAL_LEAKAGE', isFieldVerified: true }),
    ]);
  });

  it('persists DENY audit records after transaction rollback on rejected transitions', async () => {
    const { store, dataset } = createInMemoryLeakageStore({
      anomalies: [makeBaseAnomaly({ status: 'NEW', rowVersion: 1 })],
    });
    const service = new LeakageIntelligenceService(store);

    await expect(
      service.triageCase({
        scope: SCOPE,
        actorUserId: ENG_ID,
        actorRoleSnapshot: 'ENGINEER',
        requestId: 'req-bad-tr',
        ipAddress: null,
        anomalyId: ANOM_1,
        input: { targetStatus: 'RESOLVED', expectedRowVersion: 1, note: 'Illegal jump.' },
      }),
    ).rejects.toMatchObject({ code: 'TRANSITION_NOT_ALLOWED', statusCode: 422 });

    expect(dataset.anomalies[0].status).toBe('NEW');
    expect(dataset.anomalies[0].rowVersion).toBe(1);
    expect(
      dataset.audits.some((a) => a.outcome === 'DENY' && a.action === 'LEAKAGE_TRANSITION_REJECTED'),
    ).toBe(true);
  });

  it('preserves full before-and-after assessment snapshots in LEAKAGE_ASSESSMENTS_UPDATED audit', async () => {
    const { store, dataset } = createInMemoryLeakageStore({
      anomalies: [makeBaseAnomaly({ status: 'UNDER_REVIEW', rowVersion: 1 })],
      assessments: [
        {
          id: 'old-1',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'PHYSICAL_LEAKAGE',
          probabilityPct: 60,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Initial heuristic leak.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
        {
          id: 'old-2',
          anomalyId: ANOM_1,
          zoneId: ZONE_A,
          causeCategory: 'METER_INACCURACY',
          probabilityPct: 40,
          calculationBasis: 'MODEL_ESTIMATE',
          evidenceSummary: 'Initial heuristic meter.',
          isFieldVerified: false,
          dataOrigin: 'SYNTHETIC_DEMO',
          batchId: BATCH_A,
          createdAt: '2026-11-20T03:00:00.000Z',
        },
      ],
    });
    const service = new LeakageIntelligenceService(store);

    await service.updateAssessments({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-hist',
      ipAddress: null,
      anomalyId: ANOM_1,
      input: {
        expectedRowVersion: 1,
        items: [
          { causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 80, evidenceSummary: 'Engineer elevated leak.' },
          { causeCategory: 'UNAUTHORIZED_USE', estimatedCauseWeightPct: 20, evidenceSummary: 'Suspected unmetered tap.' },
        ],
      },
    });

    const audit = dataset.audits.find((a) => a.action === 'LEAKAGE_ASSESSMENTS_UPDATED');
    expect(audit).toBeTruthy();
    expect(audit?.metadataJson.before).toEqual([
      expect.objectContaining({ id: 'old-1', causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 60 }),
      expect.objectContaining({ id: 'old-2', causeCategory: 'METER_INACCURACY', estimatedCauseWeightPct: 40 }),
    ]);
    expect(audit?.metadataJson.after).toEqual([
      expect.objectContaining({ causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 80 }),
      expect.objectContaining({ causeCategory: 'UNAUTHORIZED_USE', estimatedCauseWeightPct: 20 }),
    ]);
  });

  it('does not group null-meter/null-pipeline anomalies for repeat count, increments rowVersion only on change, and computes target-scoped skippedCount', async () => {
    const anomNull1 = makeBaseAnomaly({
      id: 'cccccccc-cccc-4ccc-8ccc-000000000001',
      meterId: null,
      pipelineSegmentId: null,
      priorityScore: null,
      priorityBand: null,
      priorityVersion: null,
      rowVersion: 1,
      detectedAt: '2026-11-20T03:00:00.000Z',
    });
    const anomNull2 = makeBaseAnomaly({
      id: 'cccccccc-cccc-4ccc-8ccc-000000000002',
      meterId: null,
      pipelineSegmentId: null,
      priorityScore: null,
      priorityBand: null,
      priorityVersion: null,
      rowVersion: 1,
      detectedAt: '2026-11-18T03:00:00.000Z',
    });
    const anomPipe1 = makeBaseAnomaly({
      id: 'cccccccc-cccc-4ccc-8ccc-000000000003',
      meterId: null,
      pipelineSegmentId: 'pipe-shared',
      priorityScore: null,
      priorityBand: null,
      priorityVersion: null,
      rowVersion: 1,
      detectedAt: '2026-11-20T03:00:00.000Z',
    });
    const anomPipe2 = makeBaseAnomaly({
      id: 'cccccccc-cccc-4ccc-8ccc-000000000004',
      meterId: null,
      pipelineSegmentId: 'pipe-shared',
      priorityScore: null,
      priorityBand: null,
      priorityVersion: null,
      rowVersion: 1,
      detectedAt: '2026-11-18T03:00:00.000Z',
    });

    const { store, dataset } = createInMemoryLeakageStore({
      anomalies: [anomNull1, anomNull2, anomPipe1, anomPipe2],
    });
    const service = new LeakageIntelligenceService(store);

    // Recompute subset: anomNull1 & anomPipe1 only -> skippedCount must reflect target set (2), not full dataset (4)
    const first = await service.recomputePriority({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-rp1',
      ipAddress: null,
      input: { anomalyIds: [anomNull1.id, anomPipe1.id] },
    });
    expect(first.recomputedCount).toBe(2);
    expect(first.skippedCount).toBe(0);

    const updatedNull1 = dataset.anomalies.find((a) => a.id === anomNull1.id)!;
    const updatedPipe1 = dataset.anomalies.find((a) => a.id === anomPipe1.id)!;
    expect(updatedNull1.rowVersion).toBe(2);
    expect(updatedPipe1.rowVersion).toBe(2);
    // Null meter & null pipeline MUST NOT group with anomNull2 (persistenceRepeatPts = 0)
    const nullDetails = (updatedNull1.priorityFactorsJson as { details?: { persistenceRepeatPts?: number } })?.details;
    expect(nullDetails?.persistenceRepeatPts).toBe(0);
    // Shared pipeline with null meter MUST group with anomPipe2 (persistenceRepeatPts > 0)
    const pipeDetails = (updatedPipe1.priorityFactorsJson as { details?: { persistenceRepeatPts?: number } })?.details;
    expect(pipeDetails?.persistenceRepeatPts).toBeGreaterThan(0);

    // Second run with unchanged inputs skips both and does not bump rowVersion
    const second = await service.recomputePriority({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'req-rp2',
      ipAddress: null,
      input: { anomalyIds: [anomNull1.id, anomPipe1.id] },
    });
    expect(second.recomputedCount).toBe(0);
    expect(second.skippedCount).toBe(2);
    expect(dataset.anomalies.find((a) => a.id === anomNull1.id)!.rowVersion).toBe(2);
  });

  it('skips signals whose dataOrigin has no matching provenance batch with PROVENANCE_BATCH_NOT_FOUND warning', async () => {
    const { store, dataset } = createInMemoryLeakageStore({
      batchesByZoneAndOrigin: {
        [`${ZONE_A}:SYNTHETIC_DEMO`]: BATCH_A,
        [`${ZONE_A}:SENSOR_IOT`]: null,
      },
    });
    const mockWi = {
      async getAnomalies() {
        return {
          evaluatedSignals: [
            {
              dedupKey: 'wi-origin-synth',
              zoneId: ZONE_A,
              zoneCode: 'DMA-CHE-01',
              meterId: 'mtr-1',
              meterCode: 'FM-01',
              ruleType: 'NIGHT_FLOW_SPIKE',
              persistedAnomalyType: 'NIGHT_FLOW_SPIKE',
              severity: 'HIGH',
              confidenceScore: 80,
              confidenceBand: 'HIGH',
              status: 'NEW',
              isConfirmedLeak: false,
              observationWindowStart: '2026-11-18T19:30:00.000Z',
              observationWindowEnd: '2026-11-20T03:00:00.000Z',
              baselineWindowStart: null,
              baselineWindowEnd: null,
              observedValue: 18,
              baselineValue: 10,
              deltaPct: 80,
              zScore: 3.5,
              unit: 'L/s',
              engineName: 'neerguard-wi-rules',
              engineVersion: 'WI-RULES-1.2.0',
              corroboratedSignals: [],
              sensorCalibrationWarning: false,
              diagnosticNotes: [],
              calculationBasis: 'MODEL_ESTIMATE',
              dataOrigin: 'SYNTHETIC_DEMO',
            },
            {
              dedupKey: 'wi-origin-iot',
              zoneId: ZONE_A,
              zoneCode: 'DMA-CHE-01',
              meterId: 'mtr-1',
              meterCode: 'FM-01',
              ruleType: 'NIGHT_FLOW_SPIKE',
              persistedAnomalyType: 'NIGHT_FLOW_SPIKE',
              severity: 'HIGH',
              confidenceScore: 80,
              confidenceBand: 'HIGH',
              status: 'NEW',
              isConfirmedLeak: false,
              observationWindowStart: '2026-11-18T19:30:00.000Z',
              observationWindowEnd: '2026-11-20T03:00:00.000Z',
              baselineWindowStart: null,
              baselineWindowEnd: null,
              observedValue: 18,
              baselineValue: 10,
              deltaPct: 80,
              zScore: 3.5,
              unit: 'L/s',
              engineName: 'neerguard-wi-rules',
              engineVersion: 'WI-RULES-1.2.0',
              corroboratedSignals: [],
              sensorCalibrationWarning: false,
              diagnosticNotes: [],
              calculationBasis: 'MODEL_ESTIMATE',
              dataOrigin: 'SENSOR_IOT',
            },
          ],
          contextWarnings: [],
        };
      },
    } as unknown as WaterIntelligenceService;

    const service = new LeakageIntelligenceService(store, mockWi);
    const res = await service.ingestSignals({
      scope: SCOPE,
      actorUserId: ENG_ID,
      actorRoleSnapshot: 'ENGINEER',
      requestId: 'r-prov',
      ipAddress: null,
      input: { zoneIds: [ZONE_A], periodStart: '2026-11-01', periodEnd: '2026-11-30' },
    });

    expect(res.insertedCount).toBe(1);
    expect(dataset.anomalies[0].dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(dataset.anomalies[0].batchId).toBe(BATCH_A);
    expect(res.warnings.some((w) => w.code === 'PROVENANCE_BATCH_NOT_FOUND')).toBe(true);
  });
});

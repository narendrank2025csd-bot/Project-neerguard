import { z } from 'zod';
import {
  ANOMALY_STATUSES,
  ANOMALY_TYPES,
  DATA_ORIGINS,
  LOSS_CAUSE_CATEGORIES,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type AnomalyType,
  type CalculationBasis,
  type DataOrigin,
  type InspectionStatus,
  type LossCauseCategory,
  type SeverityLevel,
} from './enums.ts';
import {
  LEAKAGE_PRIORITY_VERSION,
  type BalanceSnapshotStatus,
  type LeakagePriorityFactors,
  type MeterOperationalStatus,
  type PipeMaterialCode,
  type PriorityConfidenceBand,
} from './leakage-prioritisation.ts';
import { isValidIsoCalendarDate, type ProvenanceViewDto } from './water-intelligence.ts';

export const LEAKAGE_INTELLIGENCE_VERSION = 'LI-1.0.0' as const;
export const CLOCK_SKEW_NOTICE_MS = 24 * 60 * 60 * 1000; // 24 hours

export const LEAKAGE_AUDIT_ACTIONS = {
  SIGNALS_INGESTED: 'LEAKAGE_SIGNALS_INGESTED',
  CASE_TRIAGED: 'LEAKAGE_CASE_TRIAGED',
  ASSESSMENTS_UPDATED: 'LEAKAGE_ASSESSMENTS_UPDATED',
  ESCALATED_TO_INSPECTION: 'LEAKAGE_ESCALATED_TO_INSPECTION',
  INSPECTION_CREATED_FROM_ANOMALY: 'INSPECTION_CREATED_FROM_ANOMALY',
  CONFIRMED_FROM_FIELD: 'LEAKAGE_CONFIRMED_FROM_FIELD',
  CONFIRMATION_CONTESTED: 'LEAKAGE_CONFIRMATION_CONTESTED',
  CONFIRMATION_REAFFIRMED: 'LEAKAGE_CONFIRMATION_REAFFIRMED',
  CONFIRMATION_OVERTURNED: 'LEAKAGE_CONFIRMATION_OVERTURNED',
  PRIORITY_RECOMPUTED: 'LEAKAGE_PRIORITY_RECOMPUTED',
  ACCESS_DENIED: 'LEAKAGE_ACCESS_DENIED',
  TRANSITION_REJECTED: 'LEAKAGE_TRANSITION_REJECTED',
} as const;

export const CONFIRMED_LEAK_INSPECTION_STATUSES: readonly InspectionStatus[] = [
  'CONFIRMED_LEAK',
  'REPAIR_ASSIGNED',
  'REPAIR_IN_PROGRESS',
  'REPAIR_COMPLETED',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'VERIFICATION_REJECTED',
  'CLOSED',
] as const;

export const RELEASED_INSPECTION_STATUSES: readonly InspectionStatus[] = [
  'METER_FAULT_REFERRED',
  'AUTHORIZED_UNMETERED',
  'FALSE_POSITIVE',
  'CANCELLED',
] as const;

export const ACTIVE_INSPECTION_EXCLUDED_STATUSES: readonly InspectionStatus[] = [
  'CLOSED',
  'CANCELLED',
] as const;

export const CAUSE_WEIGHT_METHODS = ['HEURISTIC_RULE_V1', 'ENGINEER_OVERRIDE'] as const;
export type CauseWeightMethod = (typeof CAUSE_WEIGHT_METHODS)[number];

export const LEAKAGE_SORT_FIELDS = ['priorityScore', 'detectedAt', 'estimatedExcessKl', 'severity'] as const;
export type LeakageSortField = (typeof LEAKAGE_SORT_FIELDS)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

// -----------------------------------------------------------------------------
// Zod strictObject request schemas (reject untrusted/unexpected fields)
// -----------------------------------------------------------------------------

export const leakageFilterQuerySchema = z
  .strictObject({
    startDate: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)')
      .optional(),
    endDate: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)')
      .optional(),
    districtId: z.string().uuid('Invalid district identifier').optional(),
    zoneId: z.string().uuid('Invalid zone identifier').optional(),
    dataOrigin: z.enum(DATA_ORIGINS).optional(),
    status: z.enum(ANOMALY_STATUSES).optional(),
    severity: z.enum(SEVERITY_LEVELS).optional(),
    priorityBand: z.enum(SEVERITY_LEVELS).optional(),
    anomalyType: z.enum(ANOMALY_TYPES).optional(),
    confirmedOnly: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    hasConflictOnly: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    search: z.string().trim().max(120).optional(),
    sortBy: z.enum(LEAKAGE_SORT_FIELDS).default('priorityScore'),
    sortOrder: z.enum(SORT_ORDERS).default('desc'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(
    (d) => (d.startDate && d.endDate ? d.endDate >= d.startDate : true),
    { message: 'endDate must be on or after startDate', path: ['endDate'] },
  );

export type LeakageFilterQuery = z.infer<typeof leakageFilterQuerySchema>;

export const ingestSignalsRequestSchema = z
  .strictObject({
    zoneIds: z.array(z.string().uuid('Invalid zone identifier')).min(1).max(25),
    periodStart: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)'),
    periodEnd: z
      .string()
      .refine(isValidIsoCalendarDate, 'Expected valid calendar date (YYYY-MM-DD)'),
  })
  .refine((d) => d.periodEnd >= d.periodStart, {
    message: 'periodEnd must be on or after periodStart',
    path: ['periodEnd'],
  });

export type IngestSignalsRequest = z.infer<typeof ingestSignalsRequestSchema>;

export const triageCaseRequestSchema = z.strictObject({
  targetStatus: z.enum(ANOMALY_STATUSES),
  expectedRowVersion: z.number().int().min(1),
  note: z.string().trim().max(1000).optional(),
  confirmedObservationId: z.string().uuid('Invalid observation identifier').optional(),
  resolutionNote: z.string().trim().max(1000).optional(),
});

export type TriageCaseRequest = z.infer<typeof triageCaseRequestSchema>;

export const updateAssessmentsRequestSchema = z
  .strictObject({
    expectedRowVersion: z.number().int().min(1),
    items: z
      .array(
        z.strictObject({
          causeCategory: z.enum(LOSS_CAUSE_CATEGORIES),
          estimatedCauseWeightPct: z.number().finite().min(0).max(100),
          evidenceSummary: z.string().trim().min(3).max(500),
        }),
      )
      .min(1)
      .max(LOSS_CAUSE_CATEGORIES.length),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    let sum = 0;
    for (const item of data.items) {
      if (seen.has(item.causeCategory)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate causeCategory: ${item.causeCategory}`,
          path: ['items'],
        });
      }
      seen.add(item.causeCategory);
      sum += item.estimatedCauseWeightPct;
    }
    if (Math.abs(sum - 100) > 0.01) {
      ctx.addIssue({
        code: 'custom',
        message: `Competing cause weights must sum to 100 ± 0.01% (got ${sum.toFixed(2)}%).`,
        path: ['items'],
      });
    }
  });

export type UpdateAssessmentsRequest = z.infer<typeof updateAssessmentsRequestSchema>;

export const escalateCaseRequestSchema = z.strictObject({
  expectedRowVersion: z.number().int().min(1),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional(),
  dueAt: z
    .string()
    .datetime({ offset: true })
    .optional(),
  note: z.string().trim().max(1000).optional(),
});

export type EscalateCaseRequest = z.infer<typeof escalateCaseRequestSchema>;

export const reaffirmConfirmationRequestSchema = z.strictObject({
  expectedRowVersion: z.number().int().min(1),
  confirmationAuditId: z.string().uuid('Invalid confirmation audit identifier'),
  conflictKeysResolved: z.array(z.string().trim().min(4).max(128)).min(1).max(50),
  rationale: z.string().trim().min(10).max(1000),
});

export type ReaffirmConfirmationRequest = z.infer<typeof reaffirmConfirmationRequestSchema>;

export const overturnConfirmationRequestSchema = z.strictObject({
  expectedRowVersion: z.number().int().min(1),
  confirmationAuditId: z.string().uuid('Invalid confirmation audit identifier'),
  conflictKeysResolved: z.array(z.string().trim().min(4).max(128)).min(1).max(50),
  targetStatus: z.enum(['UNDER_REVIEW', 'METER_FAULT_SUSPECTED', 'AUTHORIZED_UNMETERED', 'FALSE_POSITIVE']),
  rationale: z.string().trim().min(10).max(1000),
});

export type OverturnConfirmationRequest = z.infer<typeof overturnConfirmationRequestSchema>;

export const recomputePriorityRequestSchema = z.strictObject({
  zoneIds: z.array(z.string().uuid('Invalid zone identifier')).min(1).max(25).optional(),
  anomalyIds: z.array(z.string().uuid('Invalid anomaly identifier')).min(1).max(100).optional(),
});

export type RecomputePriorityRequest = z.infer<typeof recomputePriorityRequestSchema>;

export const reconcileConflictsRequestSchema = z.strictObject({
  anomalyId: z.string().uuid('Invalid anomaly identifier').optional(),
});

export type ReconcileConflictsRequest = z.infer<typeof reconcileConflictsRequestSchema>;

// -----------------------------------------------------------------------------
// Pure-TS FIPS 180-4 SHA-256 conflict key & post-confirmation reconstruction
// (Never imports node:crypto so Vite browser bundles stay clean)
// -----------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;

  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Approved Stage 8 deterministic conflict key:
 * lowercase SHA-256 hex digest of `${anomalyId}:${confirmationAuditId}:${contestingObservationId}`.
 */
export function buildConflictKey(
  anomalyId: string,
  confirmationAuditId: string,
  contestingObservationId: string,
): string {
  return sha256Hex(`${anomalyId}:${confirmationAuditId}:${contestingObservationId}`);
}

export interface ObservationOrderKey {
  id: string;
  serverReceivedAt: string; // ISO timestamp
}

/**
 * Deterministic server-authoritative ordering comparison.
 * Matches SQL: ORDER BY server_received_at DESC, id DESC.
 * Returns > 0 if `a` is strictly newer than `b`, < 0 if older, 0 if identical.
 */
export function compareObservationOrder(a: ObservationOrderKey, b: ObservationOrderKey): number {
  const aMs = Date.parse(a.serverReceivedAt);
  const bMs = Date.parse(b.serverReceivedAt);
  if (aMs !== bMs) {
    return aMs > bMs ? 1 : -1;
  }
  if (a.id === b.id) return 0;
  return a.id > b.id ? 1 : -1;
}

export function hasClientClockSkew(
  serverReceivedAtIso: string,
  clientRecordedAtIso: string | null | undefined,
): { skewed: boolean; reason: string | null } {
  if (!clientRecordedAtIso) {
    return { skewed: false, reason: null };
  }
  const serverMs = Date.parse(serverReceivedAtIso);
  const clientMs = Date.parse(clientRecordedAtIso);
  if (!Number.isFinite(serverMs) || !Number.isFinite(clientMs)) {
    return { skewed: false, reason: null };
  }
  if (clientMs > serverMs) {
    return {
      skewed: true,
      reason: 'Device-recorded timestamp is ahead of server receipt time (clock skew detected).',
    };
  }
  if (Math.abs(serverMs - clientMs) > CLOCK_SKEW_NOTICE_MS) {
    return {
      skewed: true,
      reason: 'Device-recorded timestamp differs from server receipt time by more than 24 hours.',
    };
  }
  return { skewed: false, reason: null };
}

export interface AuditEventForConflict {
  id: string;
  action: string;
  occurredAt: string;
  metadataJson: Record<string, unknown>;
}

export interface ObservationForConflict {
  id: string;
  inspectionId: string;
  observedCause: LossCauseCategory;
  notes: string;
  estimatedLeakLps: number | null;
  serverReceivedAt: string;
  clientRecordedAt: string | null;
  syncSource: string;
}

export interface ActiveConflictItemDto {
  conflictKey: string;
  contestingObservationId: string;
  observedCause: LossCauseCategory;
  notes: string;
  serverReceivedAt: string;
  clientRecordedAt: string | null;
  clockSkewWarning: string | null;
  resolved: boolean;
  resolutionAction: 'REAFFIRMED' | 'OVERTURNED' | null;
  resolutionAuditId: string | null;
  resolutionRationale: string | null;
  resolvedAt: string | null;
}

export interface PostConfirmationConflictStateDto {
  activeConfirmationAuditId: string | null;
  activeConfirmationInspectionId: string | null;
  activeConfirmationObservationId: string | null;
  activeConfirmationOccurredAt: string | null;
  activeConflictKeys: readonly string[];
  resolvedConflictKeys: readonly string[];
  unresolvedConflictKeys: readonly string[];
  conflicts: readonly ActiveConflictItemDto[];
  hasUnresolvedConflict: boolean;
}

/**
 * Pure audit-backed reconstruction of post-confirmation conflicts (zero extra DB table).
 * - `C_active` = latest LEAKAGE_CONFIRMED_FROM_FIELD strictly newer than latest LEAKAGE_CONFIRMATION_OVERTURNED.
 * - Contradicting observations are strictly those on `C_active.inspectionId` with
 *   `(serverReceivedAt, id) > (confirmedObs.serverReceivedAt, confirmedObs.id)` AND `observedCause !== 'PHYSICAL_LEAKAGE'`.
 */
export function reconstructPostConfirmationConflicts(params: {
  anomalyId: string;
  audits: readonly AuditEventForConflict[];
  observations: readonly ObservationForConflict[];
}): PostConfirmationConflictStateDto {
  const empty: PostConfirmationConflictStateDto = {
    activeConfirmationAuditId: null,
    activeConfirmationInspectionId: null,
    activeConfirmationObservationId: null,
    activeConfirmationOccurredAt: null,
    activeConflictKeys: [],
    resolvedConflictKeys: [],
    unresolvedConflictKeys: [],
    conflicts: [],
    hasUnresolvedConflict: false,
  };

  const sortAuditDesc = (a: AuditEventForConflict, b: AuditEventForConflict) => {
    const tDiff = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
    if (tDiff !== 0) return tDiff;
    return b.id.localeCompare(a.id);
  };

  const confirmations = params.audits
    .filter((a) => a.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD)
    .sort(sortAuditDesc);
  const overturns = params.audits
    .filter((a) => a.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_OVERTURNED)
    .sort(sortAuditDesc);

  const latestConfirm = confirmations[0];
  if (!latestConfirm) {
    return empty;
  }

  const latestOverturn = overturns[0];
  if (latestOverturn) {
    const confirmMs = Date.parse(latestConfirm.occurredAt);
    const overturnMs = Date.parse(latestOverturn.occurredAt);
    if (
      overturnMs > confirmMs ||
      (overturnMs === confirmMs && latestOverturn.id.localeCompare(latestConfirm.id) > 0)
    ) {
      return empty;
    }
  }

  const confirmedObsId =
    typeof latestConfirm.metadataJson.confirmedObservationId === 'string'
      ? latestConfirm.metadataJson.confirmedObservationId
      : null;
  const inspectionId =
    typeof latestConfirm.metadataJson.inspectionId === 'string'
      ? latestConfirm.metadataJson.inspectionId
      : null;

  if (!confirmedObsId || !inspectionId) {
    return empty;
  }

  const confirmedObs = params.observations.find(
    (o) => o.id === confirmedObsId && o.inspectionId === inspectionId,
  );

  // Use confirmedObs ordering anchor; if observation missing fall back to audit metadata serverReceivedAt
  const anchorOrder: ObservationOrderKey | null = confirmedObs
    ? { id: confirmedObs.id, serverReceivedAt: confirmedObs.serverReceivedAt }
    : typeof latestConfirm.metadataJson.confirmedObservationServerReceivedAt === 'string'
      ? {
          id: confirmedObsId,
          serverReceivedAt: latestConfirm.metadataJson.confirmedObservationServerReceivedAt,
        }
      : null;

  if (!anchorOrder) {
    return {
      ...empty,
      activeConfirmationAuditId: latestConfirm.id,
      activeConfirmationInspectionId: inspectionId,
      activeConfirmationObservationId: confirmedObsId,
      activeConfirmationOccurredAt: latestConfirm.occurredAt,
    };
  }

  // Resolution entries specifically bound to C_active
  const resolutionAudits = params.audits
    .filter(
      (a) =>
        (a.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_REAFFIRMED ||
          a.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_OVERTURNED) &&
        a.metadataJson.confirmationAuditId === latestConfirm.id,
    )
    .sort(sortAuditDesc);

  const resolvedMap = new Map<
    string,
    {
      action: 'REAFFIRMED' | 'OVERTURNED';
      auditId: string;
      rationale: string | null;
      resolvedAt: string;
    }
  >();

  for (const audit of resolutionAudits) {
    const keys = Array.isArray(audit.metadataJson.conflictKeysResolved)
      ? audit.metadataJson.conflictKeysResolved.filter((k): k is string => typeof k === 'string')
      : [];
    const rationale =
      typeof audit.metadataJson.rationale === 'string' ? audit.metadataJson.rationale : null;
    for (const key of keys) {
      if (!resolvedMap.has(key)) {
        resolvedMap.set(key, {
          action:
            audit.action === LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_REAFFIRMED
              ? 'REAFFIRMED'
              : 'OVERTURNED',
          auditId: audit.id,
          rationale,
          resolvedAt: audit.occurredAt,
        });
      }
    }
  }

  const contesting = params.observations
    .filter(
      (obs) =>
        obs.inspectionId === inspectionId &&
        obs.observedCause !== 'PHYSICAL_LEAKAGE' &&
        compareObservationOrder(
          { id: obs.id, serverReceivedAt: obs.serverReceivedAt },
          anchorOrder,
        ) > 0,
    )
    .sort((a, b) =>
      compareObservationOrder(
        { id: b.id, serverReceivedAt: b.serverReceivedAt },
        { id: a.id, serverReceivedAt: a.serverReceivedAt },
      ),
    );

  const conflicts: ActiveConflictItemDto[] = contesting.map((obs) => {
    const conflictKey = buildConflictKey(params.anomalyId, latestConfirm.id, obs.id);
    const resolution = resolvedMap.get(conflictKey);
    const skew = hasClientClockSkew(obs.serverReceivedAt, obs.clientRecordedAt);
    return {
      conflictKey,
      contestingObservationId: obs.id,
      observedCause: obs.observedCause,
      notes: obs.notes,
      serverReceivedAt: obs.serverReceivedAt,
      clientRecordedAt: obs.clientRecordedAt,
      clockSkewWarning: skew.skewed ? skew.reason : null,
      resolved: Boolean(resolution),
      resolutionAction: resolution?.action ?? null,
      resolutionAuditId: resolution?.auditId ?? null,
      resolutionRationale: resolution?.rationale ?? null,
      resolvedAt: resolution?.resolvedAt ?? null,
    };
  });

  const activeConflictKeys = conflicts.map((c) => c.conflictKey);
  const resolvedConflictKeys = conflicts.filter((c) => c.resolved).map((c) => c.conflictKey);
  const unresolvedConflictKeys = conflicts.filter((c) => !c.resolved).map((c) => c.conflictKey);

  return {
    activeConfirmationAuditId: latestConfirm.id,
    activeConfirmationInspectionId: inspectionId,
    activeConfirmationObservationId: confirmedObsId,
    activeConfirmationOccurredAt: latestConfirm.occurredAt,
    activeConflictKeys,
    resolvedConflictKeys,
    unresolvedConflictKeys,
    conflicts,
    hasUnresolvedConflict: unresolvedConflictKeys.length > 0,
  };
}

// -----------------------------------------------------------------------------
// API Response DTOs
// -----------------------------------------------------------------------------

export interface CauseAssessmentDto {
  id: string;
  anomalyId: string;
  causeCategory: LossCauseCategory;
  estimatedCauseWeightPct: number;
  weightMethod: CauseWeightMethod;
  calculationBasis: CalculationBasis;
  evidenceSummary: string;
  isFieldVerified: boolean;
  dataOrigin: DataOrigin;
  createdAt: string;
}

export interface LinkedInspectionSummaryDto {
  id: string;
  workOrderCode: string;
  status: InspectionStatus;
  priority: SeverityLevel;
  title: string;
  description: string | null;
  assignedTo: string | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  observations: readonly {
    id: string;
    observedCause: LossCauseCategory;
    estimatedLeakLps: number | null;
    meterConditionNote: string | null;
    notes: string;
    serverReceivedAt: string;
    clientRecordedAt: string | null;
    clockSkewWarning: string | null;
    syncSource: string;
  }[];
  repairs: readonly {
    id: string;
    actionTaken: string;
    status: string;
    completedAt: string | null;
    estimatedLossSavedKlDay: number | null;
  }[];
  verifications: readonly {
    id: string;
    outcome: 'PENDING' | 'APPROVED' | 'REJECTED_REOPEN';
    reviewNotes: string | null;
    submittedAt: string;
    reviewedAt: string | null;
  }[];
}

export interface LeakageQueueItemDto {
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
  pipelineSegmentId: string | null;
  pipelineSegmentCode: string | null;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  status: AnomalyStatus;
  isConfirmedLeak: boolean;
  priorityScore: number | null;
  priorityBand: SeverityLevel | null;
  priorityVersion: string | null;
  confidenceScore: number | null;
  confidenceBand: PriorityConfidenceBand | null;
  estimatedExcessKl: number | null;
  estimatedExcessCalculationBasis: CalculationBasis;
  detectedAt: string;
  windowStart: string;
  windowEnd: string;
  observedValue: number;
  baselineValue: number;
  deviationScore: number;
  unit: string;
  engineName: string;
  engineVersion: string;
  dataOrigin: DataOrigin;
  rowVersion: number;
  updatedAt: string;
  triagedAt: string | null;
  triageNotes: string | null;
  topCauseCategory: LossCauseCategory | null;
  topCauseWeightPct: number | null;
  activeInspectionStatus: InspectionStatus | null;
  activeInspectionCode: string | null;
  hasUnresolvedConflict: boolean;
  unresolvedConflictCount: number;
  scheduleContextMissing: boolean;
}

export interface LeakageOverviewDto {
  provenance: ProvenanceViewDto;
  priorityVersion: typeof LEAKAGE_PRIORITY_VERSION;
  modelEstimateDisclaimer: string;
  summary: {
    totalCases: number;
    unconfirmedCases: number;
    confirmedLeakCases: number;
    escalatedCases: number;
    unresolvedConflictCases: number;
    byPriorityBand: Record<SeverityLevel, number>;
    byStatus: Record<AnomalyStatus, number>;
    byCauseCategory: Partial<Record<LossCauseCategory, number>>;
    // Strictly MODEL_ESTIMATE; never added to Stage 7 residual real loss
    totalEstimatedExcessKl: number;
    estimatedExcessBasis: 'MODEL_ESTIMATE';
    latestStage7ResidualRealLossKl: number | null;
    stage7ResidualBasis: 'DERIVED_BALANCE';
  };
  zones: readonly {
    zoneId: string;
    zoneCode: string;
    zoneNameEn: string;
    zoneNameTa: string;
    districtId: string;
    districtCode: string;
    districtNameEn: string;
    districtNameTa: string;
  }[];
  topPriorityCases: readonly LeakageQueueItemDto[];
}

export interface LeakageQueueResponseDto {
  provenance: ProvenanceViewDto;
  items: readonly LeakageQueueItemDto[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface LeakageAuditTimelineItemDto {
  id: string;
  action: string;
  actorRoleSnapshot: string | null;
  outcome: 'ALLOW' | 'DENY' | 'ERROR';
  occurredAt: string;
  metadataJson: Record<string, unknown>;
}

export interface LeakageCaseDossierDto {
  provenance: ProvenanceViewDto;
  caseItem: LeakageQueueItemDto;
  explanationFactors: Record<string, unknown>;
  priorityFactors: LeakagePriorityFactors | null;
  balanceContext: {
    snapshotId: string | null;
    status: BalanceSnapshotStatus;
    periodStart: string | null;
    periodEnd: string | null;
    sivKl: number | null;
    sivMld: number | null;
    nrwPct: number | null;
    estimatedResidualRealLossKl: number | null;
    uncertaintyMarginKl: number | null;
    dataCompletenessPct: number | null;
    calculationBasis: 'DERIVED_BALANCE';
    dataOrigin: DataOrigin | null;
  };
  assetContext: {
    pipelineSegmentId: string | null;
    segmentCode: string | null;
    material: PipeMaterialCode | null;
    diameterMm: number | null;
    lengthM: number | null;
    installedYear: number | null;
    conditionScore: number | null;
    meterId: string | null;
    meterCode: string | null;
    meterStatus: MeterOperationalStatus | null;
    lastCalibratedAt: string | null;
  };
  assessments: readonly CauseAssessmentDto[];
  assessmentsLocked: boolean;
  linkedInspections: readonly LinkedInspectionSummaryDto[];
  activeInspection: LinkedInspectionSummaryDto | null;
  conflicts: PostConfirmationConflictStateDto;
  auditTimeline: readonly LeakageAuditTimelineItemDto[];
  allowedTransitions: readonly AnomalyStatus[];
}

export interface IngestSignalsResponseDto {
  evaluatedCount: number;
  excludedFlowDecreaseCount: number;
  insertedCount: number;
  skippedDuplicateCount: number;
  insertedIds: readonly string[];
  warnings: readonly { zoneCode: string; meterCode: string | null; code: string; message: string }[];
}

export interface RecomputePriorityResponseDto {
  priorityVersion: typeof LEAKAGE_PRIORITY_VERSION;
  recomputedCount: number;
  skippedCount: number;
  updatedIds: readonly string[];
}

export interface ReconcileConflictsResponseDto {
  scannedConfirmedCases: number;
  contestedCases: number;
  newConflictEventsLogged: number;
}

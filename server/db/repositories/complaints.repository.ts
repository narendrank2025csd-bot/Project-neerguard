import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  formatComplaintReference,
  type CitizenComplaintUpdateDto,
  type ComplaintAssignmentDto,
  type ComplaintAuditEventDto,
  type ComplaintCategory,
  type ComplaintInvestigationDto,
  type ComplaintPriority,
  type ComplaintStatus,
  type CorrectiveActionDto,
  type CorrectiveActionStatus,
  type InfrastructureCondition,
  type VerificationOutcome,
} from '../../../shared/citizen-portal.ts';
import type { DataOrigin, UserRole } from '../../../shared/enums.ts';
import type {
  LocalBodyType,
  UrbanRuralClassification,
} from '../../../shared/tn-admin-directory.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { wrapDatabaseError } from '../errors.ts';
import type { NeerguardDatabase } from '../index.ts';
import {
  citizenComplaints,
  complaintAssignments,
  complaintAuditEvents,
  complaintCorrectiveActions,
  complaintInvestigations,
  complaintPublicUpdates,
} from '../schema/complaints.ts';
import { districts } from '../schema/jurisdiction.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StoredComplaintRecord {
  id: string;
  referenceNumber: string;
  category: ComplaintCategory;
  districtCode: string;
  districtId: string | null;
  districtNameEn: string;
  districtNameTa: string;
  stateCode?: string;
  subdivisionId?: string | null;
  localBodyId?: string | null;
  localBodyType?: LocalBodyType | null;
  urbanRural?: UrbanRuralClassification | null;
  wardId?: string | null;
  wardLabel?: string | null;
  localityId?: string | null;
  manualLocality?: string | null;
  addressLandmark?: string | null;
  location: string;
  description: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  assignedDepartmentCode: string | null;
  assignedDepartmentEn: string;
  assignedDepartmentTa: string;
  assignedOfficerName: string | null;
  dueAt: string;
  submittedAt: string;
  updatedAt: string;
  attachmentName: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  rowVersion: number;
  dataOrigin: DataOrigin;
  publicUpdates: CitizenComplaintUpdateDto[];
  assignments: ComplaintAssignmentDto[];
  investigations: ComplaintInvestigationDto[];
  correctiveActions: CorrectiveActionDto[];
  auditTrail: ComplaintAuditEventDto[];
}

export interface CreateComplaintPersistencePayload {
  category: ComplaintCategory;
  districtId: string | null;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  stateCode?: string;
  subdivisionId?: string | null;
  localBodyId?: string | null;
  localBodyType?: LocalBodyType | null;
  urbanRural?: UrbanRuralClassification | null;
  wardId?: string | null;
  wardLabel?: string | null;
  localityId?: string | null;
  manualLocality?: string | null;
  addressLandmark?: string | null;
  location: string;
  description: string;
  priority: ComplaintPriority;
  assignedDepartmentEn: string;
  assignedDepartmentTa: string;
  dueAt: string;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentSizeBytes: number | null;
  dataOrigin: DataOrigin;
  initialUpdate: Omit<CitizenComplaintUpdateDto, 'id'>;
  initialAudit: Omit<ComplaintAuditEventDto, 'id' | 'complaintReference'>;
}

export interface PersistTransitionPayload {
  complaintId: string;
  expectedVersion: number;
  newStatus: ComplaintStatus;
  updatedAt: string;
  publicUpdate: Omit<CitizenComplaintUpdateDto, 'id'>;
  auditEvent: Omit<ComplaintAuditEventDto, 'id'>;
}

export interface PersistAssignmentPayload {
  complaintId: string;
  expectedVersion: number;
  newStatus: ComplaintStatus;
  departmentCode: string;
  departmentNameEn: string;
  departmentNameTa: string;
  assignedOfficerName: string | null;
  priority: ComplaintPriority;
  assignmentNote: string | null;
  assignedByUserId: string;
  assignedByRole: UserRole;
  isReassignment: boolean;
  updatedAt: string;
  publicUpdate: Omit<CitizenComplaintUpdateDto, 'id'>;
  auditEvent: Omit<ComplaintAuditEventDto, 'id'>;
}

export interface PersistInvestigationPayload {
  complaintId: string;
  expectedVersion: number;
  newStatus: ComplaintStatus;
  inspectionDate: string;
  findings: string;
  problemVerified: boolean;
  infrastructureCondition: InfrastructureCondition;
  recommendedAction: string;
  officerRemarks: string | null;
  evidenceName: string | null;
  evidenceMimeType: string | null;
  evidenceSizeBytes: number | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  updatedAt: string;
  publicUpdate: Omit<CitizenComplaintUpdateDto, 'id'>;
  auditEvent: Omit<ComplaintAuditEventDto, 'id'>;
}

export interface PersistCorrectiveActionPayload {
  complaintId: string;
  expectedVersion: number;
  newStatus: ComplaintStatus;
  actionDescription: string;
  startDate: string;
  completionDate: string | null;
  workStatus: CorrectiveActionStatus;
  remarks: string | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  updatedAt: string;
  publicUpdate: Omit<CitizenComplaintUpdateDto, 'id'>;
  auditEvent: Omit<ComplaintAuditEventDto, 'id'>;
}

export interface PersistVerificationPayload {
  complaintId: string;
  actionId: string;
  expectedVersion: number;
  outcome: Exclude<VerificationOutcome, 'PENDING'>;
  verificationNotes: string;
  verifiedByUserId: string;
  verifiedByRole: UserRole;
  updatedAt: string;
  auditEvent: Omit<ComplaintAuditEventDto, 'id'>;
}

/**
 * Storage boundary decoupling complaint business rules from PostgreSQL vs in-memory demo mode.
 */
export interface ComplaintRepository {
  readonly mode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  listAll(): Promise<StoredComplaintRecord[]>;
  findByReference(reference: string): Promise<StoredComplaintRecord | null>;
  create(payload: CreateComplaintPersistencePayload): Promise<StoredComplaintRecord>;
  applyTransition(payload: PersistTransitionPayload): Promise<StoredComplaintRecord>;
  applyAssignment(payload: PersistAssignmentPayload): Promise<StoredComplaintRecord>;
  addInvestigation(payload: PersistInvestigationPayload): Promise<StoredComplaintRecord>;
  addCorrectiveAction(payload: PersistCorrectiveActionPayload): Promise<StoredComplaintRecord>;
  verifyCorrectiveAction(payload: PersistVerificationPayload): Promise<StoredComplaintRecord>;
}

/**
 * Explicit fail-closed repository used when PostgreSQL is unavailable and
 * ENABLE_IN_MEMORY_DEMO is not explicitly enabled in non-production environments.
 */
export function createUnconfiguredComplaintRepository(): ComplaintRepository {
  const unavailable = () =>
    new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Complaint submission and tracking are temporarily unavailable while civic records storage is being connected. Please try again shortly.',
    );

  return {
    mode: 'UNCONFIGURED',
    async listAll() {
      throw unavailable();
    },
    async findByReference() {
      throw unavailable();
    },
    async create() {
      throw unavailable();
    },
    async applyTransition() {
      throw unavailable();
    },
    async applyAssignment() {
      throw unavailable();
    },
    async addInvestigation() {
      throw unavailable();
    },
    async addCorrectiveAction() {
      throw unavailable();
    },
    async verifyCorrectiveAction() {
      throw unavailable();
    },
  };
}

const MAX_IN_MEMORY_COMPLAINTS = 500;

function cloneRecord(record: StoredComplaintRecord): StoredComplaintRecord {
  return {
    ...record,
    publicUpdates: record.publicUpdates.map((u) => ({ ...u })),
    assignments: record.assignments.map((a) => ({ ...a })),
    investigations: record.investigations.map((i) => ({ ...i })),
    correctiveActions: record.correctiveActions.map((c) => ({ ...c })),
    auditTrail: record.auditTrail.map((a) => ({ ...a })),
  };
}

/**
 * In-memory deterministic demonstration repository used when PostgreSQL is unconfigured.
 */
export function createInMemoryComplaintRepository(
  initialComplaints: StoredComplaintRecord[],
): ComplaintRepository {
  const store: StoredComplaintRecord[] = initialComplaints.map(cloneRecord);
  let sequenceCounter = 1000 + store.length;

  const findMutableOrThrow = (id: string, expectedVersion: number): StoredComplaintRecord => {
    const rec = store.find((c) => c.id === id);
    if (!rec) {
      throw new AppError(404, 'COMPLAINT_NOT_FOUND', 'No complaint was found.');
    }
    if (rec.rowVersion !== expectedVersion) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This complaint was updated by another officer. Refresh and retry.',
      );
    }
    return rec;
  };

  return {
    mode: 'IN_MEMORY_DEMO',

    async listAll() {
      return store.map(cloneRecord);
    },

    async findByReference(reference: string) {
      const normalized = reference.trim().toUpperCase();
      const found = store.find((c) => c.referenceNumber.toUpperCase() === normalized);
      return found ? cloneRecord(found) : null;
    },

    async create(payload) {
      sequenceCounter += 1;
      const year = new Date().getUTCFullYear();
      const referenceNumber = formatComplaintReference(year, sequenceCounter);
      const record: StoredComplaintRecord = {
        id: crypto.randomUUID(),
        referenceNumber,
        category: payload.category,
        districtId: payload.districtId,
        districtCode: payload.districtCode,
        districtNameEn: payload.districtNameEn,
        districtNameTa: payload.districtNameTa,
        stateCode: payload.stateCode ?? 'TN',
        subdivisionId: payload.subdivisionId ?? null,
        localBodyId: payload.localBodyId ?? null,
        localBodyType: payload.localBodyType ?? null,
        urbanRural: payload.urbanRural ?? null,
        wardId: payload.wardId ?? null,
        wardLabel: payload.wardLabel ?? null,
        localityId: payload.localityId ?? null,
        manualLocality: payload.manualLocality ?? null,
        addressLandmark: payload.addressLandmark ?? null,
        location: payload.location,
        description: payload.description,
        status: 'SUBMITTED',
        priority: payload.priority,
        assignedDepartmentCode: null,
        assignedDepartmentEn: payload.assignedDepartmentEn,
        assignedDepartmentTa: payload.assignedDepartmentTa,
        assignedOfficerName: null,
        dueAt: payload.dueAt,
        submittedAt: payload.initialUpdate.updatedAt,
        updatedAt: payload.initialUpdate.updatedAt,
        attachmentName: payload.attachmentName,
        attachmentMimeType: payload.attachmentMimeType,
        attachmentSizeBytes: payload.attachmentSizeBytes,
        rowVersion: 1,
        dataOrigin: payload.dataOrigin,
        publicUpdates: [
          {
            id: crypto.randomUUID(),
            ...payload.initialUpdate,
            noteEn: payload.initialUpdate.noteEn.replace('__REF__', referenceNumber),
            noteTa: payload.initialUpdate.noteTa.replace('__REF__', referenceNumber),
          },
        ],
        assignments: [],
        investigations: [],
        correctiveActions: [],
        auditTrail: [
          {
            id: crypto.randomUUID(),
            complaintReference: referenceNumber,
            ...payload.initialAudit,
          },
        ],
      };

      store.unshift(record);
      if (store.length > MAX_IN_MEMORY_COMPLAINTS) {
        store.length = MAX_IN_MEMORY_COMPLAINTS;
      }
      return cloneRecord(record);
    },

    async applyTransition(payload) {
      const rec = findMutableOrThrow(payload.complaintId, payload.expectedVersion);
      rec.status = payload.newStatus;
      rec.updatedAt = payload.updatedAt;
      rec.rowVersion += 1;
      rec.publicUpdates.push({ id: crypto.randomUUID(), ...payload.publicUpdate });
      rec.auditTrail.unshift({ id: crypto.randomUUID(), ...payload.auditEvent });
      return cloneRecord(rec);
    },

    async applyAssignment(payload) {
      const rec = findMutableOrThrow(payload.complaintId, payload.expectedVersion);
      rec.status = payload.newStatus;
      rec.assignedDepartmentCode = payload.departmentCode;
      rec.assignedDepartmentEn = payload.departmentNameEn;
      rec.assignedDepartmentTa = payload.departmentNameTa;
      rec.assignedOfficerName = payload.assignedOfficerName;
      rec.priority = payload.priority;
      rec.updatedAt = payload.updatedAt;
      rec.rowVersion += 1;
      rec.assignments.unshift({
        id: crypto.randomUUID(),
        departmentCode: payload.departmentCode,
        departmentNameEn: payload.departmentNameEn,
        departmentNameTa: payload.departmentNameTa,
        assignedOfficerName: payload.assignedOfficerName,
        priority: payload.priority,
        assignmentNote: payload.assignmentNote,
        assignedByUserId: payload.assignedByUserId,
        assignedByRole: payload.assignedByRole,
        assignedAt: payload.updatedAt,
        isReassignment: payload.isReassignment,
      });
      rec.publicUpdates.push({ id: crypto.randomUUID(), ...payload.publicUpdate });
      rec.auditTrail.unshift({ id: crypto.randomUUID(), ...payload.auditEvent });
      return cloneRecord(rec);
    },

    async addInvestigation(payload) {
      const rec = findMutableOrThrow(payload.complaintId, payload.expectedVersion);
      rec.status = payload.newStatus;
      rec.updatedAt = payload.updatedAt;
      rec.rowVersion += 1;
      rec.investigations.unshift({
        id: crypto.randomUUID(),
        inspectionDate: payload.inspectionDate,
        findings: payload.findings,
        problemVerified: payload.problemVerified,
        infrastructureCondition: payload.infrastructureCondition,
        recommendedAction: payload.recommendedAction,
        officerRemarks: payload.officerRemarks,
        evidenceName: payload.evidenceName,
        evidenceMimeType: payload.evidenceMimeType,
        evidenceSizeBytes: payload.evidenceSizeBytes,
        recordedByUserId: payload.recordedByUserId,
        recordedByRole: payload.recordedByRole,
        recordedAt: payload.updatedAt,
      });
      rec.publicUpdates.push({ id: crypto.randomUUID(), ...payload.publicUpdate });
      rec.auditTrail.unshift({ id: crypto.randomUUID(), ...payload.auditEvent });
      return cloneRecord(rec);
    },

    async addCorrectiveAction(payload) {
      const rec = findMutableOrThrow(payload.complaintId, payload.expectedVersion);
      rec.status = payload.newStatus;
      rec.updatedAt = payload.updatedAt;
      rec.rowVersion += 1;
      rec.correctiveActions.unshift({
        id: crypto.randomUUID(),
        actionDescription: payload.actionDescription,
        startDate: payload.startDate,
        completionDate: payload.completionDate,
        workStatus: payload.workStatus,
        remarks: payload.remarks,
        recordedByUserId: payload.recordedByUserId,
        recordedByRole: payload.recordedByRole,
        recordedAt: payload.updatedAt,
        verificationOutcome: 'PENDING',
        verificationNotes: null,
        verifiedByUserId: null,
        verifiedByRole: null,
        verifiedAt: null,
      });
      rec.publicUpdates.push({ id: crypto.randomUUID(), ...payload.publicUpdate });
      rec.auditTrail.unshift({ id: crypto.randomUUID(), ...payload.auditEvent });
      return cloneRecord(rec);
    },

    async verifyCorrectiveAction(payload) {
      const rec = findMutableOrThrow(payload.complaintId, payload.expectedVersion);
      const action = rec.correctiveActions.find((a) => a.id === payload.actionId);
      if (!action) {
        throw new AppError(404, 'ACTION_NOT_FOUND', 'Corrective action record was not found.');
      }
      if (action.recordedByUserId === payload.verifiedByUserId) {
        throw new AppError(
          403,
          'SELF_VERIFICATION_FORBIDDEN',
          'A different authorised officer must verify a corrective action.',
        );
      }
      action.verificationOutcome = payload.outcome;
      action.verificationNotes = payload.verificationNotes;
      action.verifiedByUserId = payload.verifiedByUserId;
      action.verifiedByRole = payload.verifiedByRole;
      action.verifiedAt = payload.updatedAt;
      rec.updatedAt = payload.updatedAt;
      rec.rowVersion += 1;
      rec.auditTrail.unshift({ id: crypto.randomUUID(), ...payload.auditEvent });
      return cloneRecord(rec);
    },
  };
}

type DbExecutor = Pick<
  NeerguardDatabase,
  'select' | 'insert' | 'update' | 'execute'
>;

type TransactionFn = <T>(
  work: (tx: DbExecutor) => Promise<T>,
  contextLabel?: string,
) => Promise<T>;

/**
 * Durable PostgreSQL / Drizzle ORM complaint repository using parameterized queries,
 * explicit transactions, optimistic concurrency (`row_version`), and append-only audits.
 */
export function createPostgresComplaintRepository(
  getDb: () => NeerguardDatabase,
  withTransaction: TransactionFn,
): ComplaintRepository {
  async function hydrateComplaints(
    exec: DbExecutor,
    rows: Array<typeof citizenComplaints.$inferSelect>,
  ): Promise<StoredComplaintRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [updates, assignments, investigations, actions, audits] = await Promise.all([
      exec
        .select()
        .from(complaintPublicUpdates)
        .where(inArray(complaintPublicUpdates.complaintId, ids))
        .orderBy(asc(complaintPublicUpdates.updatedAt)),
      exec
        .select()
        .from(complaintAssignments)
        .where(inArray(complaintAssignments.complaintId, ids))
        .orderBy(desc(complaintAssignments.assignedAt)),
      exec
        .select()
        .from(complaintInvestigations)
        .where(inArray(complaintInvestigations.complaintId, ids))
        .orderBy(desc(complaintInvestigations.recordedAt)),
      exec
        .select()
        .from(complaintCorrectiveActions)
        .where(inArray(complaintCorrectiveActions.complaintId, ids))
        .orderBy(desc(complaintCorrectiveActions.recordedAt)),
      exec
        .select()
        .from(complaintAuditEvents)
        .where(inArray(complaintAuditEvents.complaintId, ids))
        .orderBy(desc(complaintAuditEvents.timestamp)),
    ]);

    const groupBy = <T extends { complaintId: string }>(list: T[]): Map<string, T[]> => {
      const map = new Map<string, T[]>();
      for (const item of list) {
        const arr = map.get(item.complaintId);
        if (arr) arr.push(item);
        else map.set(item.complaintId, [item]);
      }
      return map;
    };

    const updMap = groupBy(updates);
    const asgMap = groupBy(assignments);
    const invMap = groupBy(investigations);
    const actMap = groupBy(actions);
    const audMap = groupBy(audits);

    return rows.map((r) => ({
      id: r.id,
      referenceNumber: r.referenceNumber,
      category: r.category,
      districtId: r.districtId,
      districtCode: r.districtCode,
      districtNameEn: r.districtNameEn,
      districtNameTa: r.districtNameTa,
      stateCode: r.stateCode,
      subdivisionId: r.subdivisionId,
      localBodyId: r.localBodyId,
      localBodyType: r.localBodyType as LocalBodyType | null,
      urbanRural: r.urbanRural as UrbanRuralClassification | null,
      wardId: r.wardId,
      wardLabel: r.wardLabel,
      localityId: r.localityId,
      manualLocality: r.manualLocality,
      addressLandmark: r.addressLandmark,
      location: r.location,
      description: r.description,
      status: r.status,
      priority: r.priority,
      assignedDepartmentCode: r.assignedDepartmentCode,
      assignedDepartmentEn: r.assignedDepartmentEn,
      assignedDepartmentTa: r.assignedDepartmentTa,
      assignedOfficerName: r.assignedOfficerName,
      dueAt: r.dueAt.toISOString(),
      submittedAt: r.submittedAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      attachmentName: r.attachmentName,
      attachmentMimeType: r.attachmentMimeType,
      attachmentSizeBytes: r.attachmentSizeBytes,
      rowVersion: r.rowVersion,
      dataOrigin: r.dataOrigin,
      publicUpdates: (updMap.get(r.id) ?? []).map((u) => ({
        id: u.id,
        status: u.status,
        milestoneKey: u.milestoneKey,
        noteEn: u.noteEn,
        noteTa: u.noteTa,
        actorDepartmentEn: u.actorDepartmentEn,
        actorDepartmentTa: u.actorDepartmentTa,
        updatedAt: u.updatedAt.toISOString(),
      })),
      assignments: (asgMap.get(r.id) ?? []).map((a) => ({
        id: a.id,
        departmentCode: a.departmentCode,
        departmentNameEn: a.departmentNameEn,
        departmentNameTa: a.departmentNameTa,
        assignedOfficerName: a.assignedOfficerName,
        priority: a.priority,
        assignmentNote: a.assignmentNote,
        assignedByUserId: a.assignedByUserId,
        assignedByRole: a.assignedByRole,
        assignedAt: a.assignedAt.toISOString(),
        isReassignment: a.isReassignment,
      })),
      investigations: (invMap.get(r.id) ?? []).map((i) => ({
        id: i.id,
        inspectionDate: i.inspectionDate,
        findings: i.findings,
        problemVerified: i.problemVerified,
        infrastructureCondition: i.infrastructureCondition,
        recommendedAction: i.recommendedAction,
        officerRemarks: i.officerRemarks,
        evidenceName: i.evidenceName,
        evidenceMimeType: i.evidenceMimeType,
        evidenceSizeBytes: i.evidenceSizeBytes,
        recordedByUserId: i.recordedByUserId,
        recordedByRole: i.recordedByRole,
        recordedAt: i.recordedAt.toISOString(),
      })),
      correctiveActions: (actMap.get(r.id) ?? []).map((c) => ({
        id: c.id,
        actionDescription: c.actionDescription,
        startDate: c.startDate,
        completionDate: c.completionDate,
        workStatus: c.workStatus,
        remarks: c.remarks,
        recordedByUserId: c.recordedByUserId,
        recordedByRole: c.recordedByRole,
        recordedAt: c.recordedAt.toISOString(),
        verificationOutcome: c.verificationOutcome,
        verificationNotes: c.verificationNotes,
        verifiedByUserId: c.verifiedByUserId,
        verifiedByRole: c.verifiedByRole,
        verifiedAt: c.verifiedAt ? c.verifiedAt.toISOString() : null,
      })),
      auditTrail: (audMap.get(r.id) ?? []).map((e) => ({
        id: e.id,
        complaintReference: e.complaintReference,
        actorUserId: e.actorUserId,
        actorRole: e.actorRole as ComplaintAuditEventDto['actorRole'],
        action: e.action,
        previousState: e.previousState,
        newState: e.newState,
        reason: e.reason,
        timestamp: e.timestamp.toISOString(),
      })),
    }));
  }

  async function loadOneById(exec: DbExecutor, id: string): Promise<StoredComplaintRecord> {
    const rows = await exec
      .select()
      .from(citizenComplaints)
      .where(eq(citizenComplaints.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new AppError(404, 'COMPLAINT_NOT_FOUND', 'No complaint was found.');
    }
    const [hydrated] = await hydrateComplaints(exec, rows);
    return hydrated;
  }

  function assertOptimisticLock(updatedRows: Array<{ id: string }>): void {
    if (updatedRows.length === 0) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This complaint was updated by another officer. Refresh and retry.',
      );
    }
  }

  return {
    mode: 'POSTGRES',

    async listAll() {
      try {
        const db = getDb();
        const rows = await db
          .select()
          .from(citizenComplaints)
          .orderBy(desc(citizenComplaints.submittedAt))
          .limit(500);
        return await hydrateComplaints(db, rows);
      } catch (error) {
        throw wrapDatabaseError(error, 'list citizen complaints');
      }
    },

    async findByReference(reference: string) {
      try {
        const normalized = reference.trim().toUpperCase();
        const db = getDb();
        const rows = await db
          .select()
          .from(citizenComplaints)
          .where(sql`UPPER(${citizenComplaints.referenceNumber}) = ${normalized}`)
          .limit(1);
        if (rows.length === 0) return null;
        const [hydrated] = await hydrateComplaints(db, rows);
        return hydrated;
      } catch (error) {
        throw wrapDatabaseError(error, 'find citizen complaint');
      }
    },

    async create(payload) {
      return await withTransaction(async (tx) => {
        const seqRes = await tx.execute<{ nextval: string }>(
          sql`SELECT nextval('citizen_complaint_ref_seq')::text AS nextval`,
        );
        const seqNum = Number(seqRes.rows[0]?.nextval ?? Date.now() % 100000);
        const year = new Date().getUTCFullYear();
        const referenceNumber = formatComplaintReference(year, seqNum);
        const submittedDate = new Date(payload.initialUpdate.updatedAt);

        // Resolve an operational `districts` UUID when available without fabricating rows
        // or failing inserts for the 34 districts awaiting operational onboarding.
        let resolvedDistrictId: string | null = null;
        if (payload.districtId && UUID_PATTERN.test(payload.districtId)) {
          const existing = await tx
            .select({ id: districts.id })
            .from(districts)
            .where(eq(districts.id, payload.districtId))
            .limit(1);
          resolvedDistrictId = existing[0]?.id ?? null;
        }
        if (!resolvedDistrictId) {
          const byCode = await tx
            .select({ id: districts.id })
            .from(districts)
            .where(eq(districts.code, payload.districtCode))
            .limit(1);
          resolvedDistrictId = byCode[0]?.id ?? null;
        }

        const [inserted] = await tx
          .insert(citizenComplaints)
          .values({
            referenceNumber,
            category: payload.category,
            districtId: resolvedDistrictId,
            districtCode: payload.districtCode,
            districtNameEn: payload.districtNameEn,
            districtNameTa: payload.districtNameTa,
            stateCode: payload.stateCode ?? 'TN',
            subdivisionId: payload.subdivisionId ?? null,
            localBodyId: payload.localBodyId ?? null,
            localBodyType: payload.localBodyType ?? null,
            urbanRural: payload.urbanRural ?? null,
            wardId: payload.wardId ?? null,
            wardLabel: payload.wardLabel ?? null,
            localityId: payload.localityId ?? null,
            manualLocality: payload.manualLocality ?? null,
            addressLandmark: payload.addressLandmark ?? null,
            location: payload.location,
            description: payload.description,
            status: 'SUBMITTED',
            priority: payload.priority,
            assignedDepartmentCode: null,
            assignedDepartmentEn: payload.assignedDepartmentEn,
            assignedDepartmentTa: payload.assignedDepartmentTa,
            assignedOfficerName: null,
            dueAt: new Date(payload.dueAt),
            attachmentName: payload.attachmentName,
            attachmentMimeType: payload.attachmentMimeType,
            attachmentSizeBytes: payload.attachmentSizeBytes,
            rowVersion: 1,
            dataOrigin: payload.dataOrigin,
            submittedAt: submittedDate,
            updatedAt: submittedDate,
          })
          .returning();

        await tx.insert(complaintPublicUpdates).values({
          complaintId: inserted.id,
          status: payload.initialUpdate.status,
          milestoneKey: payload.initialUpdate.milestoneKey,
          noteEn: payload.initialUpdate.noteEn.replace('__REF__', referenceNumber),
          noteTa: payload.initialUpdate.noteTa.replace('__REF__', referenceNumber),
          actorDepartmentEn: payload.initialUpdate.actorDepartmentEn,
          actorDepartmentTa: payload.initialUpdate.actorDepartmentTa,
          updatedAt: submittedDate,
        });

        await tx.insert(complaintAuditEvents).values({
          complaintId: inserted.id,
          complaintReference: referenceNumber,
          actorUserId: payload.initialAudit.actorUserId,
          actorRole: payload.initialAudit.actorRole,
          action: payload.initialAudit.action,
          previousState: payload.initialAudit.previousState,
          newState: payload.initialAudit.newState,
          reason: payload.initialAudit.reason,
          timestamp: submittedDate,
        });

        return await loadOneById(tx, inserted.id);
      }, 'create citizen complaint');
    },

    async applyTransition(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const updated = await tx
          .update(citizenComplaints)
          .set({
            status: payload.newStatus,
            rowVersion: sql`${citizenComplaints.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(citizenComplaints.id, payload.complaintId),
              eq(citizenComplaints.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: citizenComplaints.id });
        assertOptimisticLock(updated);

        await tx.insert(complaintPublicUpdates).values({
          complaintId: payload.complaintId,
          status: payload.publicUpdate.status,
          milestoneKey: payload.publicUpdate.milestoneKey,
          noteEn: payload.publicUpdate.noteEn,
          noteTa: payload.publicUpdate.noteTa,
          actorDepartmentEn: payload.publicUpdate.actorDepartmentEn,
          actorDepartmentTa: payload.publicUpdate.actorDepartmentTa,
          updatedAt: now,
        });

        await tx.insert(complaintAuditEvents).values({
          complaintId: payload.complaintId,
          complaintReference: payload.auditEvent.complaintReference,
          actorUserId: payload.auditEvent.actorUserId,
          actorRole: payload.auditEvent.actorRole,
          action: payload.auditEvent.action,
          previousState: payload.auditEvent.previousState,
          newState: payload.auditEvent.newState,
          reason: payload.auditEvent.reason,
          timestamp: now,
        });

        return await loadOneById(tx, payload.complaintId);
      }, 'transition citizen complaint');
    },

    async applyAssignment(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const updated = await tx
          .update(citizenComplaints)
          .set({
            status: payload.newStatus,
            assignedDepartmentCode: payload.departmentCode,
            assignedDepartmentEn: payload.departmentNameEn,
            assignedDepartmentTa: payload.departmentNameTa,
            assignedOfficerName: payload.assignedOfficerName,
            priority: payload.priority,
            rowVersion: sql`${citizenComplaints.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(citizenComplaints.id, payload.complaintId),
              eq(citizenComplaints.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: citizenComplaints.id });
        assertOptimisticLock(updated);

        await tx.insert(complaintAssignments).values({
          complaintId: payload.complaintId,
          departmentCode: payload.departmentCode,
          departmentNameEn: payload.departmentNameEn,
          departmentNameTa: payload.departmentNameTa,
          assignedOfficerName: payload.assignedOfficerName,
          priority: payload.priority,
          assignmentNote: payload.assignmentNote,
          assignedByUserId: payload.assignedByUserId,
          assignedByRole: payload.assignedByRole,
          isReassignment: payload.isReassignment,
          assignedAt: now,
        });

        await tx.insert(complaintPublicUpdates).values({
          complaintId: payload.complaintId,
          status: payload.publicUpdate.status,
          milestoneKey: payload.publicUpdate.milestoneKey,
          noteEn: payload.publicUpdate.noteEn,
          noteTa: payload.publicUpdate.noteTa,
          actorDepartmentEn: payload.publicUpdate.actorDepartmentEn,
          actorDepartmentTa: payload.publicUpdate.actorDepartmentTa,
          updatedAt: now,
        });

        await tx.insert(complaintAuditEvents).values({
          complaintId: payload.complaintId,
          complaintReference: payload.auditEvent.complaintReference,
          actorUserId: payload.auditEvent.actorUserId,
          actorRole: payload.auditEvent.actorRole,
          action: payload.auditEvent.action,
          previousState: payload.auditEvent.previousState,
          newState: payload.auditEvent.newState,
          reason: payload.auditEvent.reason,
          timestamp: now,
        });

        return await loadOneById(tx, payload.complaintId);
      }, 'assign citizen complaint');
    },

    async addInvestigation(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const updated = await tx
          .update(citizenComplaints)
          .set({
            status: payload.newStatus,
            rowVersion: sql`${citizenComplaints.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(citizenComplaints.id, payload.complaintId),
              eq(citizenComplaints.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: citizenComplaints.id });
        assertOptimisticLock(updated);

        await tx.insert(complaintInvestigations).values({
          complaintId: payload.complaintId,
          inspectionDate: payload.inspectionDate,
          findings: payload.findings,
          problemVerified: payload.problemVerified,
          infrastructureCondition: payload.infrastructureCondition,
          recommendedAction: payload.recommendedAction,
          officerRemarks: payload.officerRemarks,
          evidenceName: payload.evidenceName,
          evidenceMimeType: payload.evidenceMimeType,
          evidenceSizeBytes: payload.evidenceSizeBytes,
          recordedByUserId: payload.recordedByUserId,
          recordedByRole: payload.recordedByRole,
          recordedAt: now,
        });

        await tx.insert(complaintPublicUpdates).values({
          complaintId: payload.complaintId,
          status: payload.publicUpdate.status,
          milestoneKey: payload.publicUpdate.milestoneKey,
          noteEn: payload.publicUpdate.noteEn,
          noteTa: payload.publicUpdate.noteTa,
          actorDepartmentEn: payload.publicUpdate.actorDepartmentEn,
          actorDepartmentTa: payload.publicUpdate.actorDepartmentTa,
          updatedAt: now,
        });

        await tx.insert(complaintAuditEvents).values({
          complaintId: payload.complaintId,
          complaintReference: payload.auditEvent.complaintReference,
          actorUserId: payload.auditEvent.actorUserId,
          actorRole: payload.auditEvent.actorRole,
          action: payload.auditEvent.action,
          previousState: payload.auditEvent.previousState,
          newState: payload.auditEvent.newState,
          reason: payload.auditEvent.reason,
          timestamp: now,
        });

        return await loadOneById(tx, payload.complaintId);
      }, 'record complaint investigation');
    },

    async addCorrectiveAction(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const updated = await tx
          .update(citizenComplaints)
          .set({
            status: payload.newStatus,
            rowVersion: sql`${citizenComplaints.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(citizenComplaints.id, payload.complaintId),
              eq(citizenComplaints.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: citizenComplaints.id });
        assertOptimisticLock(updated);

        await tx.insert(complaintCorrectiveActions).values({
          complaintId: payload.complaintId,
          actionDescription: payload.actionDescription,
          startDate: payload.startDate,
          completionDate: payload.completionDate,
          workStatus: payload.workStatus,
          remarks: payload.remarks,
          recordedByUserId: payload.recordedByUserId,
          recordedByRole: payload.recordedByRole,
          recordedAt: now,
          verificationOutcome: 'PENDING',
        });

        await tx.insert(complaintPublicUpdates).values({
          complaintId: payload.complaintId,
          status: payload.publicUpdate.status,
          milestoneKey: payload.publicUpdate.milestoneKey,
          noteEn: payload.publicUpdate.noteEn,
          noteTa: payload.publicUpdate.noteTa,
          actorDepartmentEn: payload.publicUpdate.actorDepartmentEn,
          actorDepartmentTa: payload.publicUpdate.actorDepartmentTa,
          updatedAt: now,
        });

        await tx.insert(complaintAuditEvents).values({
          complaintId: payload.complaintId,
          complaintReference: payload.auditEvent.complaintReference,
          actorUserId: payload.auditEvent.actorUserId,
          actorRole: payload.auditEvent.actorRole,
          action: payload.auditEvent.action,
          previousState: payload.auditEvent.previousState,
          newState: payload.auditEvent.newState,
          reason: payload.auditEvent.reason,
          timestamp: now,
        });

        return await loadOneById(tx, payload.complaintId);
      }, 'record corrective action');
    },

    async verifyCorrectiveAction(payload) {
      return await withTransaction(async (tx) => {
        const now = new Date(payload.updatedAt);
        const existingActions = await tx
          .select({
            id: complaintCorrectiveActions.id,
            recordedByUserId: complaintCorrectiveActions.recordedByUserId,
          })
          .from(complaintCorrectiveActions)
          .where(
            and(
              eq(complaintCorrectiveActions.id, payload.actionId),
              eq(complaintCorrectiveActions.complaintId, payload.complaintId),
            ),
          )
          .limit(1);

        if (existingActions.length === 0) {
          throw new AppError(404, 'ACTION_NOT_FOUND', 'Corrective action record was not found.');
        }
        if (existingActions[0].recordedByUserId === payload.verifiedByUserId) {
          throw new AppError(
            403,
            'SELF_VERIFICATION_FORBIDDEN',
            'A different authorised officer must verify a corrective action.',
          );
        }

        const updatedComplaint = await tx
          .update(citizenComplaints)
          .set({
            rowVersion: sql`${citizenComplaints.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(citizenComplaints.id, payload.complaintId),
              eq(citizenComplaints.rowVersion, payload.expectedVersion),
            ),
          )
          .returning({ id: citizenComplaints.id });
        assertOptimisticLock(updatedComplaint);

        await tx
          .update(complaintCorrectiveActions)
          .set({
            verificationOutcome: payload.outcome,
            verificationNotes: payload.verificationNotes,
            verifiedByUserId: payload.verifiedByUserId,
            verifiedByRole: payload.verifiedByRole,
            verifiedAt: now,
          })
          .where(eq(complaintCorrectiveActions.id, payload.actionId));

        await tx.insert(complaintAuditEvents).values({
          complaintId: payload.complaintId,
          complaintReference: payload.auditEvent.complaintReference,
          actorUserId: payload.auditEvent.actorUserId,
          actorRole: payload.auditEvent.actorRole,
          action: payload.auditEvent.action,
          previousState: payload.auditEvent.previousState,
          newState: payload.auditEvent.newState,
          reason: payload.auditEvent.reason,
          timestamp: now,
        });

        return await loadOneById(tx, payload.complaintId);
      }, 'verify corrective action');
    },
  };
}

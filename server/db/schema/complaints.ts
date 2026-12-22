import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  CORRECTIVE_ACTION_STATUSES,
  INFRASTRUCTURE_CONDITIONS,
  VERIFICATION_OUTCOMES,
} from '../../../shared/citizen-portal.ts';
import { dataOriginEnum, userRoleEnum } from './enums.ts';
import { districts } from './jurisdiction.ts';

export const complaintCategoryEnum = pgEnum('complaint_category', COMPLAINT_CATEGORIES);
export const complaintStatusEnum = pgEnum('complaint_status', COMPLAINT_STATUSES);
export const complaintPriorityEnum = pgEnum('complaint_priority', COMPLAINT_PRIORITIES);
export const infrastructureConditionEnum = pgEnum(
  'infrastructure_condition',
  INFRASTRUCTURE_CONDITIONS,
);
export const correctiveActionStatusEnum = pgEnum(
  'corrective_action_status',
  CORRECTIVE_ACTION_STATUSES,
);
export const complaintVerificationOutcomeEnum = pgEnum(
  'complaint_verification_outcome',
  VERIFICATION_OUTCOMES,
);
export const complaintMilestoneKeyEnum = pgEnum('complaint_milestone_key', [
  'RECEIVED',
  'REVIEW_COMPLETED',
  'ASSIGNED_DEPT',
  'INVESTIGATION_STARTED',
  'ACTION_UNDERWAY',
  'RESOLUTION_SUBMITTED',
  'CLOSED',
  'REJECTED',
]);

export const citizenComplaints = pgTable(
  'citizen_complaints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referenceNumber: text('reference_number').notNull().unique(),
    category: complaintCategoryEnum('category').notNull(),
    districtId: uuid('district_id').references(() => districts.id, { onDelete: 'restrict' }),
    districtCode: text('district_code').notNull(),
    districtNameEn: text('district_name_en').notNull(),
    districtNameTa: text('district_name_ta').notNull(),
    stateCode: text('state_code').notNull().default('TN'),
    subdivisionId: text('subdivision_id'),
    localBodyId: text('local_body_id'),
    localBodyType: text('local_body_type'),
    urbanRural: text('urban_rural'),
    wardId: text('ward_id'),
    wardLabel: text('ward_label'),
    localityId: text('locality_id'),
    manualLocality: text('manual_locality'),
    addressLandmark: text('address_landmark'),
    location: text('location').notNull(),
    description: text('description').notNull(),
    status: complaintStatusEnum('status').notNull().default('SUBMITTED'),
    priority: complaintPriorityEnum('priority').notNull().default('MEDIUM'),
    assignedDepartmentCode: text('assigned_department_code'),
    assignedDepartmentEn: text('assigned_department_en').notNull(),
    assignedDepartmentTa: text('assigned_department_ta').notNull(),
    assignedOfficerName: text('assigned_officer_name'),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    attachmentName: text('attachment_name'),
    attachmentMimeType: text('attachment_mime_type'),
    attachmentSizeBytes: integer('attachment_size_bytes'),
    rowVersion: integer('row_version').notNull().default(1),
    dataOrigin: dataOriginEnum('data_origin').notNull().default('MANUAL_ENTRY'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_citizen_complaints_district_status').on(table.districtCode, table.status),
    index('idx_citizen_complaints_admin_district_status').on(
      table.districtCode,
      table.status,
      table.submittedAt,
    ),
    index('idx_citizen_complaints_local_body_status').on(table.localBodyId, table.status),
    index('idx_citizen_complaints_status_due').on(table.status, table.dueAt),
    index('idx_citizen_complaints_priority_submitted').on(table.priority, table.submittedAt),
    index('idx_citizen_complaints_dept_status').on(table.assignedDepartmentCode, table.status),
    check('chk_citizen_complaints_row_version', sql`${table.rowVersion} >= 1`),
    check(
      'chk_citizen_complaints_district_code_format',
      sql`${table.districtCode} ~ '^TN-[A-Z]{2,4}$'`,
    ),
    check(
      'chk_citizen_complaints_urban_rural',
      sql`${table.urbanRural} IS NULL OR ${table.urbanRural} IN ('URBAN', 'RURAL')`,
    ),
    check(
      'chk_citizen_complaints_local_body_type',
      sql`${table.localBodyType} IS NULL OR ${table.localBodyType} IN ('MUNICIPAL_CORPORATION', 'MUNICIPALITY', 'TOWN_PANCHAYAT', 'DISTRICT_PANCHAYAT', 'BLOCK_PANCHAYAT', 'VILLAGE_PANCHAYAT')`,
    ),
    check(
      'chk_citizen_complaints_attachment_size',
      sql`${table.attachmentSizeBytes} IS NULL OR (${table.attachmentSizeBytes} > 0 AND ${table.attachmentSizeBytes} <= 5242880)`,
    ),
  ],
);

export const complaintPublicUpdates = pgTable(
  'complaint_public_updates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => citizenComplaints.id, { onDelete: 'restrict' }),
    status: complaintStatusEnum('status').notNull(),
    milestoneKey: complaintMilestoneKeyEnum('milestone_key').notNull(),
    noteEn: text('note_en').notNull(),
    noteTa: text('note_ta').notNull(),
    actorDepartmentEn: text('actor_department_en').notNull(),
    actorDepartmentTa: text('actor_department_ta').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_complaint_public_updates_complaint').on(table.complaintId, table.updatedAt)],
);

export const complaintAssignments = pgTable(
  'complaint_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => citizenComplaints.id, { onDelete: 'restrict' }),
    departmentCode: text('department_code').notNull(),
    departmentNameEn: text('department_name_en').notNull(),
    departmentNameTa: text('department_name_ta').notNull(),
    assignedOfficerName: text('assigned_officer_name'),
    priority: complaintPriorityEnum('priority').notNull(),
    assignmentNote: text('assignment_note'),
    assignedByUserId: text('assigned_by_user_id').notNull(),
    assignedByRole: userRoleEnum('assigned_by_role').notNull(),
    isReassignment: boolean('is_reassignment').notNull().default(false),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_complaint_assignments_complaint').on(table.complaintId, table.assignedAt)],
);

export const complaintInvestigations = pgTable(
  'complaint_investigations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => citizenComplaints.id, { onDelete: 'restrict' }),
    inspectionDate: text('inspection_date').notNull(),
    findings: text('findings').notNull(),
    problemVerified: boolean('problem_verified').notNull(),
    infrastructureCondition: infrastructureConditionEnum('infrastructure_condition').notNull(),
    recommendedAction: text('recommended_action').notNull(),
    officerRemarks: text('officer_remarks'),
    evidenceName: text('evidence_name'),
    evidenceMimeType: text('evidence_mime_type'),
    evidenceSizeBytes: integer('evidence_size_bytes'),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByRole: userRoleEnum('recorded_by_role').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_complaint_investigations_complaint').on(table.complaintId, table.recordedAt),
    check(
      'chk_complaint_investigations_evidence_size',
      sql`${table.evidenceSizeBytes} IS NULL OR (${table.evidenceSizeBytes} > 0 AND ${table.evidenceSizeBytes} <= 5242880)`,
    ),
  ],
);

export const complaintCorrectiveActions = pgTable(
  'complaint_corrective_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => citizenComplaints.id, { onDelete: 'restrict' }),
    actionDescription: text('action_description').notNull(),
    startDate: text('start_date').notNull(),
    completionDate: text('completion_date'),
    workStatus: correctiveActionStatusEnum('work_status').notNull(),
    remarks: text('remarks'),
    recordedByUserId: text('recorded_by_user_id').notNull(),
    recordedByRole: userRoleEnum('recorded_by_role').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    verificationOutcome: complaintVerificationOutcomeEnum('verification_outcome')
      .notNull()
      .default('PENDING'),
    verificationNotes: text('verification_notes'),
    verifiedByUserId: text('verified_by_user_id'),
    verifiedByRole: userRoleEnum('verified_by_role'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_complaint_actions_complaint').on(table.complaintId, table.recordedAt),
    check(
      'chk_complaint_action_distinct_verifier',
      sql`${table.verifiedByUserId} IS NULL OR ${table.verifiedByUserId} IS DISTINCT FROM ${table.recordedByUserId}`,
    ),
  ],
);

export const complaintAuditEvents = pgTable(
  'complaint_audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => citizenComplaints.id, { onDelete: 'restrict' }),
    complaintReference: text('complaint_reference').notNull(),
    actorUserId: text('actor_user_id').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    previousState: complaintStatusEnum('previous_state'),
    newState: complaintStatusEnum('new_state'),
    reason: text('reason'),
    timestamp: timestamp('timestamp', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_complaint_audit_events_complaint').on(table.complaintId, table.timestamp),
    index('idx_complaint_audit_events_reference').on(table.complaintReference, table.timestamp),
  ],
);

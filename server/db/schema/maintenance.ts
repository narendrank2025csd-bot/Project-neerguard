import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  dataOriginEnum,
  inspectionStatusEnum,
  lossCauseCategoryEnum,
  mediaScanStatusEnum,
  severityLevelEnum,
  syncSourceEnum,
  verificationOutcomeEnum,
} from './enums.ts';
import { users } from './identity.ts';
import { distributionZones, pipelineSegments } from './infrastructure.ts';
import { anomalyEvents } from './leakage.ts';
import { dataProvenanceBatches } from './provenance.ts';

export const inspections = pgTable(
  'inspections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workOrderCode: text('work_order_code').notNull().unique(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    pipelineSegmentId: uuid('pipeline_segment_id').references(() => pipelineSegments.id, {
      onDelete: 'set null',
    }),
    anomalyId: uuid('anomaly_id').references(() => anomalyEvents.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    priority: severityLevelEnum('priority').notNull(),
    status: inspectionStatusEnum('status').notNull().default('OPEN'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    assignedTo: uuid('assigned_to').references(() => users.id, { onDelete: 'set null' }),
    dueAt: timestamp('due_at', { withTimezone: true }),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    // Offline submission deduplication & optimistic concurrency guard
    clientSubmissionId: uuid('client_submission_id').unique(),
    rowVersion: integer('row_version').notNull().default(1),
    dataOrigin: dataOriginEnum('data_origin').notNull(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataProvenanceBatches.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inspections_zone_status').on(table.zoneId, table.status),
    index('idx_inspections_assigned_status').on(table.assignedTo, table.status),
    uniqueIndex('uq_active_inspection_per_anomaly')
      .on(table.anomalyId)
      .where(sql`${table.anomalyId} IS NOT NULL AND ${table.status} NOT IN ('CLOSED', 'CANCELLED')`),
    check('chk_inspections_row_version', sql`${table.rowVersion} >= 1`),
  ],
);

export const inspectionObservations = pgTable(
  'inspection_observations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspectionId: uuid('inspection_id')
      .notNull()
      .references(() => inspections.id, { onDelete: 'restrict' }),
    submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    observedCause: lossCauseCategoryEnum('observed_cause').notNull(),
    estimatedLeakLps: numeric('estimated_leak_lps', { precision: 10, scale: 3 }),
    meterConditionNote: text('meter_condition_note'),
    notes: text('notes').notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    clientSubmissionId: uuid('client_submission_id').unique(),
    clientRecordedAt: timestamp('client_recorded_at', { withTimezone: true }),
    serverReceivedAt: timestamp('server_received_at', { withTimezone: true }).notNull().defaultNow(),
    syncSource: syncSourceEnum('sync_source').notNull().default('ONLINE'),
  },
  (table) => [
    index('idx_observations_inspection').on(table.inspectionId),
    check(
      'chk_observations_leak_non_negative',
      sql`${table.estimatedLeakLps} IS NULL OR ${table.estimatedLeakLps} >= 0`,
    ),
  ],
);

export const inspectionMedia = pgTable(
  'inspection_media',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspectionId: uuid('inspection_id')
      .notNull()
      .references(() => inspections.id, { onDelete: 'restrict' }),
    observationId: uuid('observation_id').references(() => inspectionObservations.id, {
      onDelete: 'set null',
    }),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    storageProvider: text('storage_provider').notNull(),
    objectKey: text('object_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: text('sha256_checksum').notNull(),
    caption: text('caption'),
    scanStatus: mediaScanStatusEnum('scan_status').notNull().default('PENDING'),
    clientSubmissionId: uuid('client_submission_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_media_inspection').on(table.inspectionId),
    check('chk_media_size_bounds', sql`${table.sizeBytes} > 0 AND ${table.sizeBytes} <= 10485760`),
  ],
);

export const repairRecords = pgTable(
  'repair_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspectionId: uuid('inspection_id')
      .notNull()
      .references(() => inspections.id, { onDelete: 'restrict' }),
    performedBy: uuid('performed_by').references(() => users.id, { onDelete: 'set null' }),
    actionTaken: text('action_taken').notNull(),
    materialsUsed: text('materials_used'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    estimatedLossSavedKlDay: numeric('estimated_loss_saved_kl_day', { precision: 12, scale: 3 }),
    status: text('status').notNull(),
    clientSubmissionId: uuid('client_submission_id').unique(),
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_repairs_inspection').on(table.inspectionId),
    check('chk_repairs_row_version', sql`${table.rowVersion} >= 1`),
    check(
      'chk_repairs_saved_non_negative',
      sql`${table.estimatedLossSavedKlDay} IS NULL OR ${table.estimatedLossSavedKlDay} >= 0`,
    ),
  ],
);

export const repairVerifications = pgTable(
  'repair_verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inspectionId: uuid('inspection_id')
      .notNull()
      .references(() => inspections.id, { onDelete: 'restrict' }),
    repairRecordId: uuid('repair_record_id')
      .notNull()
      .references(() => repairRecords.id, { onDelete: 'restrict' }),
    submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    postRepairFlowNote: text('post_repair_flow_note'),
    outcome: verificationOutcomeEnum('outcome').notNull().default('PENDING'),
    reviewNotes: text('review_notes'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    clientSubmissionId: uuid('client_submission_id').unique(),
  },
  (table) => [
    index('idx_verifications_inspection').on(table.inspectionId),
    // Enforces separation of duties: reviewer cannot be the same user who submitted the repair verification
    check(
      'chk_verification_distinct_reviewer',
      sql`${table.reviewedBy} IS NULL OR ${table.reviewedBy} IS DISTINCT FROM ${table.submittedBy}`,
    ),
  ],
);

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  DATA_IMPORT_DATASET_CATEGORIES,
  DATA_IMPORT_ROW_STATUSES,
  DATA_IMPORT_STATUSES,
  type DataImportResultSummary,
  type ImportRowValidationIssue,
} from '../../../shared/data-imports.ts';
import { userRoleEnum } from './enums.ts';
import { infraDataSourceEnum } from './infrastructure-intelligence.ts';

export const dataImportStatusEnum = pgEnum('data_import_status', DATA_IMPORT_STATUSES);
export const dataImportDatasetCategoryEnum = pgEnum(
  'data_import_dataset_category',
  DATA_IMPORT_DATASET_CATEGORIES,
);
export const dataImportRowStatusEnum = pgEnum('data_import_row_status', DATA_IMPORT_ROW_STATUSES);

export const dataImportBatches = pgTable(
  'data_import_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    importRef: text('import_ref').notNull().unique(),
    datasetCategory: dataImportDatasetCategoryEnum('dataset_category').notNull(),
    originalFilename: text('original_filename').notNull(),
    sourceClassification: infraDataSourceEnum('source_classification')
      .notNull()
      .default('VERIFIED_IMPORT'),
    status: dataImportStatusEnum('status').notNull().default('VALIDATED'),
    districtCode: text('district_code'),
    uploadedByUserId: text('uploaded_by_user_id').notNull(),
    uploadedByRole: userRoleEnum('uploaded_by_role').notNull(),
    totalRows: integer('total_rows').notNull().default(0),
    validRows: integer('valid_rows').notNull().default(0),
    invalidRows: integer('invalid_rows').notNull().default(0),
    duplicateRows: integer('duplicate_rows').notNull().default(0),
    approvedRows: integer('approved_rows').notNull().default(0),
    importedRows: integer('imported_rows').notNull().default(0),
    approvedByUserId: text('approved_by_user_id'),
    approvedByRole: userRoleEnum('approved_by_role'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    notes: text('notes'),
    importedAt: timestamp('imported_at', { withTimezone: true }),
    resultSummary: jsonb('result_summary').$type<DataImportResultSummary | null>(),
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_data_import_batches_status').on(table.status, table.createdAt),
    index('idx_data_import_batches_district').on(table.districtCode, table.datasetCategory),
    check('chk_data_import_batches_row_version', sql`${table.rowVersion} >= 1`),
    check(
      'chk_data_import_distinct_approver',
      sql`${table.approvedByUserId} IS NULL OR ${table.approvedByUserId} IS DISTINCT FROM ${table.uploadedByUserId}`,
    ),
  ],
);

export const dataImportRows = pgTable(
  'data_import_rows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataImportBatches.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    rawData: jsonb('raw_data').$type<Record<string, string>>().notNull(),
    normalizedData: jsonb('normalized_data').$type<Record<string, unknown> | null>(),
    validationStatus: dataImportRowStatusEnum('validation_status').notNull(),
    errors: jsonb('errors').$type<readonly ImportRowValidationIssue[]>().notNull().default([]),
    warnings: jsonb('warnings').$type<readonly ImportRowValidationIssue[]>().notNull().default([]),
    isDuplicate: boolean('is_duplicate').notNull().default(false),
    approvedForImport: boolean('approved_for_import').notNull().default(false),
    targetAssetRef: text('target_asset_ref'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_data_import_batch_row').on(table.batchId, table.rowNumber),
    index('idx_data_import_rows_batch_status').on(table.batchId, table.validationStatus),
  ],
);

export const dataImportAuditEvents = pgTable(
  'data_import_audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => dataImportBatches.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    previousStatus: dataImportStatusEnum('previous_status'),
    newStatus: dataImportStatusEnum('new_status'),
    actorUserId: text('actor_user_id').notNull(),
    actorRole: text('actor_role').notNull(),
    reason: text('reason'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_data_import_audit_batch').on(table.batchId, table.occurredAt)],
);

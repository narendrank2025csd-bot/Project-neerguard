import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { auditOutcomeEnum, reportFormatEnum } from './enums.ts';
import { users } from './identity.ts';

export const reportExports = pgTable(
  'report_exports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    reportType: text('report_type').notNull(),
    format: reportFormatEnum('format').notNull(),
    filtersJson: jsonb('filters_json').$type<Record<string, unknown>>().notNull(),
    dataOriginSummary: text('data_origin_summary').notNull(),
    rowCount: integer('row_count').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_report_exports_requester').on(table.requestedBy, table.createdAt),
    check('chk_report_exports_row_count', sql`${table.rowCount} >= 0`),
  ],
);

/**
 * Append-only security & accountability audit log.
 * Database-level immutability (BEFORE UPDATE/DELETE trigger + REVOKE privileges)
 * is enforced in 0002_audit_immutability.sql.
 *
 * `prev_hash` and `entry_hash` form a SHA-256 tamper-evident chain.
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    // Snapshot preserved even if user record is later modified or deactivated
    actorRoleSnapshot: text('actor_role_snapshot'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    outcome: auditOutcomeEnum('outcome').notNull(),
    requestId: text('request_id'),
    ipAddress: text('ip_address'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    prevHash: text('prev_hash'),
    entryHash: text('entry_hash').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_logs_occurred_at').on(table.occurredAt),
    index('idx_audit_logs_actor_time').on(table.actorUserId, table.occurredAt),
    index('idx_audit_logs_resource').on(table.resourceType, table.resourceId),
    index('idx_audit_logs_action').on(table.action),
  ],
);

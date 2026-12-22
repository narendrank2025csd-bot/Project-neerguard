import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  CORRECTIVE_ACTION_STATUSES,
  INFRASTRUCTURE_CONDITIONS,
  VERIFICATION_OUTCOMES,
} from '../../shared/citizen-portal.ts';
import { wrapDatabaseError } from '../../server/db/errors.ts';
import * as complaintSchema from '../../server/db/schema/complaints.ts';
import * as rootSchema from '../../server/db/schema/index.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');
const MIGRATION_0007_PATH = path.join(MIGRATIONS_DIR, '0007_citizen_complaints_schema.sql');

describe('Stage 12 complaint persistence migration & Drizzle schema', () => {
  it('orders migration 0007 immediately after 0006 without modifying prior migrations', () => {
    const migrations = listMigrationFiles(MIGRATIONS_DIR);
    expect(migrations[0]).toBe('0000_initial_schema.sql');
    expect(migrations[6]).toBe('0006_geographic_geometry_backfill.sql');
    expect(migrations[7]).toBe('0007_citizen_complaints_schema.sql');
  });

  it('defines additive, constraint-enforced SQL schema with immutability and least-privilege grants', () => {
    expect(fs.existsSync(MIGRATION_0007_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_0007_PATH, 'utf8');

    // Non-destructive guarantees (evaluate executable SQL, ignoring rollback documentation comments)
    const executableSql = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(executableSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executableSql).not.toMatch(/\bTRUNCATE\s+TABLE\b/i);

    // Core sequence and tables
    expect(sql).toContain('citizen_complaint_ref_seq');
    for (const table of [
      'citizen_complaints',
      'complaint_public_updates',
      'complaint_assignments',
      'complaint_investigations',
      'complaint_corrective_actions',
      'complaint_audit_events',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }

    // Referential integrity & optimistic concurrency
    expect(sql).toContain('REFERENCES districts(id) ON DELETE RESTRICT');
    expect(sql).toContain('row_version INTEGER NOT NULL DEFAULT 1');

    // Separation of duties enforced at database level
    expect(sql).toContain('chk_complaint_action_distinct_verifier');
    expect(sql).toContain('verified_by_user_id IS DISTINCT FROM recorded_by_user_id');

    // Attachment size bounds (5 MB)
    expect(sql).toContain('5242880');

    // Triggers for updated_at and immutable append-only audit events
    expect(sql).toContain('trg_citizen_complaints_updated_at');
    expect(sql).toContain('trg_complaint_audit_events_immutable');
    expect(sql).toContain('complaint_audit_events is append-only');

    // Least-privilege runtime role grants
    expect(sql).toContain("rolname = 'neerguard_app'");
    expect(sql).toContain('REVOKE UPDATE, DELETE, TRUNCATE ON complaint_audit_events FROM neerguard_app');
  });

  it('exports all 6 complaint tables from Drizzle schema matching shared enums', () => {
    expect(getTableName(complaintSchema.citizenComplaints)).toBe('citizen_complaints');
    expect(getTableName(complaintSchema.complaintPublicUpdates)).toBe('complaint_public_updates');
    expect(getTableName(complaintSchema.complaintAssignments)).toBe('complaint_assignments');
    expect(getTableName(complaintSchema.complaintInvestigations)).toBe('complaint_investigations');
    expect(getTableName(complaintSchema.complaintCorrectiveActions)).toBe(
      'complaint_corrective_actions',
    );
    expect(getTableName(complaintSchema.complaintAuditEvents)).toBe('complaint_audit_events');

    // Re-exported from root schema barrel
    expect(rootSchema.citizenComplaints).toBe(complaintSchema.citizenComplaints);
    expect(rootSchema.complaintAuditEvents).toBe(complaintSchema.complaintAuditEvents);

    // Enum parity with shared/citizen-portal.ts
    expect(complaintSchema.complaintCategoryEnum.enumValues).toEqual([...COMPLAINT_CATEGORIES]);
    expect(complaintSchema.complaintStatusEnum.enumValues).toEqual([...COMPLAINT_STATUSES]);
    expect(complaintSchema.complaintPriorityEnum.enumValues).toEqual([...COMPLAINT_PRIORITIES]);
    expect(complaintSchema.infrastructureConditionEnum.enumValues).toEqual([
      ...INFRASTRUCTURE_CONDITIONS,
    ]);
    expect(complaintSchema.correctiveActionStatusEnum.enumValues).toEqual([
      ...CORRECTIVE_ACTION_STATUSES,
    ]);
    expect(complaintSchema.complaintVerificationOutcomeEnum.enumValues).toEqual([
      ...VERIFICATION_OUTCOMES,
    ]);
  });

  it('classifies complaint_audit_events immutability trigger failures as AUDIT_IMMUTABLE', () => {
    const wrapped = wrapDatabaseError(
      new Error('complaint_audit_events is append-only; UPDATE and DELETE are forbidden'),
      'update complaint audit',
    );
    expect(wrapped.code).toBe('AUDIT_IMMUTABLE');
  });
});

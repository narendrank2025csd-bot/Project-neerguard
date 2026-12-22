import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  DATA_IMPORT_DATASET_CATEGORIES,
  DATA_IMPORT_ROW_STATUSES,
  DATA_IMPORT_STATUSES,
} from '../../shared/data-imports.ts';
import { wrapDatabaseError } from '../../server/db/errors.ts';
import * as dataImportsSchema from '../../server/db/schema/data-imports.ts';
import * as rootSchema from '../../server/db/schema/index.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');
const MIGRATION_0009_PATH = path.join(MIGRATIONS_DIR, '0009_data_imports_schema.sql');

describe('Stage 14 data imports migration & Drizzle schema', () => {
  it('orders migration 0009 immediately after 0008 without modifying prior migrations', () => {
    const migrations = listMigrationFiles(MIGRATIONS_DIR);
    expect(migrations[0]).toBe('0000_initial_schema.sql');
    expect(migrations[8]).toBe('0008_infrastructure_intelligence_schema.sql');
    expect(migrations[9]).toBe('0009_data_imports_schema.sql');
  });

  it('defines additive, constraint-enforced SQL schema with separation-of-duties, immutability, and least-privilege grants', () => {
    expect(fs.existsSync(MIGRATION_0009_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_0009_PATH, 'utf8');

    const executableSql = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(executableSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(executableSql).not.toMatch(/\bTRUNCATE\s+TABLE\b/i);

    for (const table of [
      'data_import_batches',
      'data_import_rows',
      'data_import_audit_events',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }

    expect(sql).toContain('CREATE SEQUENCE IF NOT EXISTS data_import_ref_seq');
    expect(sql).toContain('chk_data_import_distinct_approver');
    expect(sql).toContain('trg_data_import_audit_events_immutable');
    expect(sql).toContain('data_import_audit_events is append-only');
    expect(sql).toContain("rolname = 'neerguard_app'");
    expect(sql).toContain(
      'REVOKE UPDATE, DELETE, TRUNCATE ON data_import_audit_events FROM neerguard_app',
    );
  });

  it('exports all 3 data import tables from Drizzle schema matching shared enums', () => {
    expect(getTableName(dataImportsSchema.dataImportBatches)).toBe('data_import_batches');
    expect(getTableName(dataImportsSchema.dataImportRows)).toBe('data_import_rows');
    expect(getTableName(dataImportsSchema.dataImportAuditEvents)).toBe('data_import_audit_events');

    expect(rootSchema.dataImportBatches).toBe(dataImportsSchema.dataImportBatches);
    expect(rootSchema.dataImportRows).toBe(dataImportsSchema.dataImportRows);
    expect(rootSchema.dataImportAuditEvents).toBe(dataImportsSchema.dataImportAuditEvents);

    expect(dataImportsSchema.dataImportStatusEnum.enumValues).toEqual([...DATA_IMPORT_STATUSES]);
    expect(dataImportsSchema.dataImportDatasetCategoryEnum.enumValues).toEqual([
      ...DATA_IMPORT_DATASET_CATEGORIES,
    ]);
    expect(dataImportsSchema.dataImportRowStatusEnum.enumValues).toEqual([
      ...DATA_IMPORT_ROW_STATUSES,
    ]);
  });

  it('classifies data_import_audit_events immutability trigger failures as AUDIT_IMMUTABLE', () => {
    const wrapped = wrapDatabaseError(
      new Error('data_import_audit_events is append-only; UPDATE and DELETE are forbidden'),
      'update data import audit event',
    );
    expect(wrapped.code).toBe('AUDIT_IMMUTABLE');
  });
});

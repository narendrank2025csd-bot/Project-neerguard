import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  DataImportAuditEventDto,
  DataImportBatchDetailDto,
  DataImportBatchSummaryDto,
  DataImportDatasetCategory,
  DataImportResultSummary,
  DataImportRowDto,
  DataImportRowStatus,
  DataImportStatus,
  ImportRowValidationIssue,
} from '../../../shared/data-imports.ts';
import type { UserRole } from '../../../shared/enums.ts';
import type { InfrastructureDataSource } from '../../../shared/infrastructure-intelligence.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { wrapDatabaseError } from '../errors.ts';
import type { NeerguardDatabase } from '../index.ts';
import {
  dataImportAuditEvents,
  dataImportBatches,
  dataImportRows,
} from '../schema/data-imports.ts';

export interface CreateImportBatchPayload {
  importRef: string;
  datasetCategory: DataImportDatasetCategory;
  originalFilename: string;
  sourceClassification: InfrastructureDataSource;
  status: DataImportStatus;
  districtCode: string | null;
  uploadedByUserId: string;
  uploadedByRole: UserRole;
  notes: string | null;
  rows: Array<{
    rowNumber: number;
    rawData: Record<string, string>;
    normalizedData: Record<string, unknown> | null;
    validationStatus: DataImportRowStatus;
    errors: readonly ImportRowValidationIssue[];
    warnings: readonly ImportRowValidationIssue[];
    isDuplicate: boolean;
    approvedForImport: boolean;
    targetAssetRef: string | null;
  }>;
  auditAction: string;
  auditReason: string | null;
  createdAt: string;
}

export interface TransitionBatchStatusPayload {
  batchId: string;
  expectedVersion: number;
  previousStatus: DataImportStatus;
  newStatus: DataImportStatus;
  actorUserId: string;
  actorRole: UserRole;
  action: string;
  reason?: string | null;
  approvedByUserId?: string | null;
  approvedByRole?: UserRole | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  importedAt?: string | null;
  importedRows?: number;
  resultSummary?: DataImportResultSummary | null;
  importedRowIds?: readonly string[];
  updatedAt: string;
}

export interface DataImportRepository {
  readonly mode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  listAll(): Promise<DataImportBatchSummaryDto[]>;
  findByRef(importRef: string): Promise<DataImportBatchDetailDto | null>;
  createBatch(payload: CreateImportBatchPayload): Promise<DataImportBatchDetailDto>;
  toggleRowApproval(
    batchId: string,
    rowId: string,
    approvedForImport: boolean,
  ): Promise<DataImportBatchDetailDto>;
  transitionBatchStatus(payload: TransitionBatchStatusPayload): Promise<DataImportBatchDetailDto>;
}

/**
 * Explicit fail-closed repository used when PostgreSQL is unavailable and
 * ENABLE_IN_MEMORY_DEMO is not explicitly enabled in non-production environments.
 */
export function createUnconfiguredDataImportRepository(): DataImportRepository {
  const unavailable = () =>
    new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'PostgreSQL is not configured in this environment. Data import batches require a live database connection.',
    );

  return {
    mode: 'UNCONFIGURED',
    async listAll() {
      throw unavailable();
    },
    async findByRef() {
      throw unavailable();
    },
    async createBatch() {
      throw unavailable();
    },
    async toggleRowApproval() {
      throw unavailable();
    },
    async transitionBatchStatus() {
      throw unavailable();
    },
  };
}

function summarizeRows(rows: readonly DataImportRowDto[]) {
  return {
    totalRows: rows.length,
    validRows: rows.filter((r) => r.validationStatus === 'VALID' || r.validationStatus === 'IMPORTED')
      .length,
    invalidRows: rows.filter((r) => r.validationStatus === 'INVALID').length,
    duplicateRows: rows.filter((r) => r.validationStatus === 'DUPLICATE' || r.isDuplicate).length,
    approvedRows: rows.filter((r) => r.approvedForImport && r.validationStatus !== 'INVALID').length,
    importedRows: rows.filter((r) => r.validationStatus === 'IMPORTED').length,
  };
}

function toSummary(detail: DataImportBatchDetailDto): DataImportBatchSummaryDto {
  const { rows: _rows, auditTrail: _audit, ...summary } = detail;
  return summary;
}

export function createInMemoryDataImportRepository(): DataImportRepository {
  const store = new Map<string, DataImportBatchDetailDto>();

  return {
    mode: 'IN_MEMORY_DEMO',
    async listAll() {
      return [...store.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(toSummary);
    },
    async findByRef(importRef) {
      const target = importRef.toUpperCase();
      for (const batch of store.values()) {
        if (batch.importRef.toUpperCase() === target) {
          return structuredClone(batch);
        }
      }
      return null;
    },
    async createBatch(payload) {
      const id = crypto.randomUUID();
      const rows: DataImportRowDto[] = payload.rows.map((r) => ({
        id: crypto.randomUUID(),
        rowNumber: r.rowNumber,
        rawData: { ...r.rawData },
        normalizedData: r.normalizedData ? { ...r.normalizedData } : null,
        validationStatus: r.validationStatus,
        errors: [...r.errors],
        warnings: [...r.warnings],
        isDuplicate: r.isDuplicate,
        approvedForImport: r.approvedForImport,
        targetAssetRef: r.targetAssetRef,
        createdAt: payload.createdAt,
      }));
      const counts = summarizeRows(rows);
      const auditTrail: DataImportAuditEventDto[] = [
        {
          id: crypto.randomUUID(),
          batchId: id,
          action: payload.auditAction,
          previousStatus: 'DRAFT',
          newStatus: payload.status,
          actorUserId: payload.uploadedByUserId,
          actorRole: payload.uploadedByRole,
          reason: payload.auditReason,
          metadata: {
            filename: payload.originalFilename,
            totalRows: counts.totalRows,
            validRows: counts.validRows,
            invalidRows: counts.invalidRows,
            duplicateRows: counts.duplicateRows,
          },
          occurredAt: payload.createdAt,
        },
      ];
      const detail: DataImportBatchDetailDto = {
        id,
        importRef: payload.importRef,
        datasetCategory: payload.datasetCategory,
        originalFilename: payload.originalFilename,
        sourceClassification: payload.sourceClassification,
        status: payload.status,
        districtCode: payload.districtCode,
        uploadedByUserId: payload.uploadedByUserId,
        uploadedByRole: payload.uploadedByRole,
        totalRows: counts.totalRows,
        validRows: counts.validRows,
        invalidRows: counts.invalidRows,
        duplicateRows: counts.duplicateRows,
        approvedRows: counts.approvedRows,
        importedRows: 0,
        approvedByUserId: null,
        approvedByRole: null,
        approvedAt: null,
        rejectionReason: null,
        notes: payload.notes,
        importedAt: null,
        resultSummary: null,
        rowVersion: 1,
        createdAt: payload.createdAt,
        updatedAt: payload.createdAt,
        rows,
        auditTrail,
      };
      store.set(id, detail);
      return structuredClone(detail);
    },
    async toggleRowApproval(batchId, rowId, approvedForImport) {
      const batch = store.get(batchId);
      if (!batch) {
        throw new AppError(404, 'IMPORT_NOT_FOUND', 'Data import batch not found.');
      }
      const nextRows = batch.rows.map((r) => {
        if (r.id !== rowId) return r;
        if (r.validationStatus !== 'VALID') {
          throw new AppError(
            400,
            'ROW_NOT_APPROVABLE',
            'Only valid, non-duplicate rows can be selected for import.',
          );
        }
        return { ...r, approvedForImport };
      });
      const counts = summarizeRows(nextRows);
      const updated: DataImportBatchDetailDto = {
        ...batch,
        rows: nextRows,
        approvedRows: counts.approvedRows,
        updatedAt: new Date().toISOString(),
      };
      store.set(batchId, updated);
      return structuredClone(updated);
    },
    async transitionBatchStatus(payload) {
      const batch = store.get(payload.batchId);
      if (!batch) {
        throw new AppError(404, 'IMPORT_NOT_FOUND', 'Data import batch not found.');
      }
      if (batch.rowVersion !== payload.expectedVersion) {
        throw new AppError(
          409,
          'VERSION_CONFLICT',
          'Import batch was modified concurrently. Refresh and retry.',
        );
      }
      const importedSet = new Set(payload.importedRowIds ?? []);
      const nextRows = batch.rows.map((r) =>
        importedSet.has(r.id) ? { ...r, validationStatus: 'IMPORTED' as const } : r,
      );
      const auditEntry: DataImportAuditEventDto = {
        id: crypto.randomUUID(),
        batchId: batch.id,
        action: payload.action,
        previousStatus: payload.previousStatus,
        newStatus: payload.newStatus,
        actorUserId: payload.actorUserId,
        actorRole: payload.actorRole,
        reason: payload.reason ?? null,
        metadata: payload.resultSummary ? { ...payload.resultSummary } : {},
        occurredAt: payload.updatedAt,
      };
      const updated: DataImportBatchDetailDto = {
        ...batch,
        status: payload.newStatus,
        approvedByUserId:
          payload.approvedByUserId !== undefined ? payload.approvedByUserId : batch.approvedByUserId,
        approvedByRole:
          payload.approvedByRole !== undefined ? payload.approvedByRole : batch.approvedByRole,
        approvedAt: payload.approvedAt !== undefined ? payload.approvedAt : batch.approvedAt,
        rejectionReason:
          payload.rejectionReason !== undefined ? payload.rejectionReason : batch.rejectionReason,
        importedAt: payload.importedAt !== undefined ? payload.importedAt : batch.importedAt,
        importedRows:
          payload.importedRows !== undefined ? payload.importedRows : batch.importedRows,
        resultSummary:
          payload.resultSummary !== undefined ? payload.resultSummary : batch.resultSummary,
        rows: nextRows,
        auditTrail: [...batch.auditTrail, auditEntry],
        rowVersion: batch.rowVersion + 1,
        updatedAt: payload.updatedAt,
      };
      store.set(batch.id, updated);
      return structuredClone(updated);
    },
  };
}

function mapBatchRow(row: typeof dataImportBatches.$inferSelect): DataImportBatchSummaryDto {
  return {
    id: row.id,
    importRef: row.importRef,
    datasetCategory: row.datasetCategory,
    originalFilename: row.originalFilename,
    sourceClassification: row.sourceClassification,
    status: row.status,
    districtCode: row.districtCode,
    uploadedByUserId: row.uploadedByUserId,
    uploadedByRole: row.uploadedByRole,
    totalRows: row.totalRows,
    validRows: row.validRows,
    invalidRows: row.invalidRows,
    duplicateRows: row.duplicateRows,
    approvedRows: row.approvedRows,
    importedRows: row.importedRows,
    approvedByUserId: row.approvedByUserId,
    approvedByRole: row.approvedByRole,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    rejectionReason: row.rejectionReason,
    notes: row.notes,
    importedAt: row.importedAt ? row.importedAt.toISOString() : null,
    resultSummary: row.resultSummary ?? null,
    rowVersion: row.rowVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createPostgresDataImportRepository(
  getDb: () => NeerguardDatabase,
  withTransaction: <T>(fn: (tx: NeerguardDatabase) => Promise<T>) => Promise<T>,
): DataImportRepository {
  async function loadDetail(
    db: NeerguardDatabase,
    batchRow: typeof dataImportBatches.$inferSelect,
  ): Promise<DataImportBatchDetailDto> {
    const [rows, audits] = await Promise.all([
      db
        .select()
        .from(dataImportRows)
        .where(eq(dataImportRows.batchId, batchRow.id))
        .orderBy(asc(dataImportRows.rowNumber)),
      db
        .select()
        .from(dataImportAuditEvents)
        .where(eq(dataImportAuditEvents.batchId, batchRow.id))
        .orderBy(asc(dataImportAuditEvents.occurredAt)),
    ]);

    return {
      ...mapBatchRow(batchRow),
      rows: rows.map((r) => ({
        id: r.id,
        rowNumber: r.rowNumber,
        rawData: r.rawData,
        normalizedData: r.normalizedData ?? null,
        validationStatus: r.validationStatus,
        errors: r.errors ?? [],
        warnings: r.warnings ?? [],
        isDuplicate: r.isDuplicate,
        approvedForImport: r.approvedForImport,
        targetAssetRef: r.targetAssetRef,
        createdAt: r.createdAt.toISOString(),
      })),
      auditTrail: audits.map((a) => ({
        id: a.id,
        batchId: a.batchId,
        action: a.action,
        previousStatus: a.previousStatus,
        newStatus: a.newStatus,
        actorUserId: a.actorUserId,
        actorRole: a.actorRole as UserRole | 'SYSTEM',
        reason: a.reason,
        metadata: a.metadata ?? {},
        occurredAt: a.occurredAt.toISOString(),
      })),
    };
  }

  return {
    mode: 'POSTGRES',
    async listAll() {
      try {
        const db = getDb();
        const rows = await db
          .select()
          .from(dataImportBatches)
          .orderBy(desc(dataImportBatches.createdAt));
        return rows.map(mapBatchRow);
      } catch (err) {
        throw wrapDatabaseError(err, 'list data import batches');
      }
    },
    async findByRef(importRef) {
      try {
        const db = getDb();
        const [batch] = await db
          .select()
          .from(dataImportBatches)
          .where(eq(dataImportBatches.importRef, importRef.toUpperCase()))
          .limit(1);
        if (!batch) return null;
        return loadDetail(db, batch);
      } catch (err) {
        throw wrapDatabaseError(err, 'find data import batch');
      }
    },
    async createBatch(payload) {
      try {
        return await withTransaction(async (tx) => {
          const validCount = payload.rows.filter((r) => r.validationStatus === 'VALID').length;
          const invalidCount = payload.rows.filter((r) => r.validationStatus === 'INVALID').length;
          const dupCount = payload.rows.filter(
            (r) => r.validationStatus === 'DUPLICATE' || r.isDuplicate,
          ).length;
          const approvedCount = payload.rows.filter(
            (r) => r.approvedForImport && r.validationStatus === 'VALID',
          ).length;

          const [batch] = await tx
            .insert(dataImportBatches)
            .values({
              importRef: payload.importRef,
              datasetCategory: payload.datasetCategory,
              originalFilename: payload.originalFilename,
              sourceClassification: payload.sourceClassification,
              status: payload.status,
              districtCode: payload.districtCode,
              uploadedByUserId: payload.uploadedByUserId,
              uploadedByRole: payload.uploadedByRole,
              totalRows: payload.rows.length,
              validRows: validCount,
              invalidRows: invalidCount,
              duplicateRows: dupCount,
              approvedRows: approvedCount,
              importedRows: 0,
              notes: payload.notes,
              rowVersion: 1,
              createdAt: new Date(payload.createdAt),
              updatedAt: new Date(payload.createdAt),
            })
            .returning();

          if (payload.rows.length > 0) {
            await tx.insert(dataImportRows).values(
              payload.rows.map((r) => ({
                batchId: batch.id,
                rowNumber: r.rowNumber,
                rawData: r.rawData,
                normalizedData: r.normalizedData,
                validationStatus: r.validationStatus,
                errors: r.errors,
                warnings: r.warnings,
                isDuplicate: r.isDuplicate,
                approvedForImport: r.approvedForImport,
                targetAssetRef: r.targetAssetRef,
              })),
            );
          }

          await tx.insert(dataImportAuditEvents).values({
            batchId: batch.id,
            action: payload.auditAction,
            previousStatus: 'DRAFT',
            newStatus: payload.status,
            actorUserId: payload.uploadedByUserId,
            actorRole: payload.uploadedByRole,
            reason: payload.auditReason,
            metadata: {
              filename: payload.originalFilename,
              totalRows: payload.rows.length,
              validRows: validCount,
              invalidRows: invalidCount,
              duplicateRows: dupCount,
            },
            occurredAt: new Date(payload.createdAt),
          });

          return loadDetail(tx, batch);
        });
      } catch (err) {
        throw wrapDatabaseError(err, 'create data import batch');
      }
    },
    async toggleRowApproval(batchId, rowId, approvedForImport) {
      try {
        return await withTransaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(dataImportRows)
            .where(and(eq(dataImportRows.id, rowId), eq(dataImportRows.batchId, batchId)))
            .limit(1);
          if (!row) {
            throw new AppError(404, 'IMPORT_ROW_NOT_FOUND', 'Staged row not found.');
          }
          if (row.validationStatus !== 'VALID') {
            throw new AppError(
              400,
              'ROW_NOT_APPROVABLE',
              'Only valid, non-duplicate rows can be selected for import.',
            );
          }
          await tx
            .update(dataImportRows)
            .set({ approvedForImport })
            .where(eq(dataImportRows.id, rowId));

          const [countRow] = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(dataImportRows)
            .where(
              and(
                eq(dataImportRows.batchId, batchId),
                eq(dataImportRows.approvedForImport, true),
                eq(dataImportRows.validationStatus, 'VALID'),
              ),
            );
          const [batch] = await tx
            .update(dataImportBatches)
            .set({ approvedRows: countRow?.count ?? 0 })
            .where(eq(dataImportBatches.id, batchId))
            .returning();
          return loadDetail(tx, batch);
        });
      } catch (err) {
        throw wrapDatabaseError(err, 'toggle import row approval');
      }
    },
    async transitionBatchStatus(payload) {
      try {
        return await withTransaction(async (tx) => {
          const [updated] = await tx
            .update(dataImportBatches)
            .set({
              status: payload.newStatus,
              approvedByUserId:
                payload.approvedByUserId !== undefined ? payload.approvedByUserId : undefined,
              approvedByRole:
                payload.approvedByRole !== undefined ? payload.approvedByRole : undefined,
              approvedAt:
                payload.approvedAt !== undefined
                  ? payload.approvedAt
                    ? new Date(payload.approvedAt)
                    : null
                  : undefined,
              rejectionReason:
                payload.rejectionReason !== undefined ? payload.rejectionReason : undefined,
              importedAt:
                payload.importedAt !== undefined
                  ? payload.importedAt
                    ? new Date(payload.importedAt)
                    : null
                  : undefined,
              importedRows:
                payload.importedRows !== undefined ? payload.importedRows : undefined,
              resultSummary:
                payload.resultSummary !== undefined ? payload.resultSummary : undefined,
              rowVersion: payload.expectedVersion + 1,
              updatedAt: new Date(payload.updatedAt),
            })
            .where(
              and(
                eq(dataImportBatches.id, payload.batchId),
                eq(dataImportBatches.rowVersion, payload.expectedVersion),
              ),
            )
            .returning();

          if (!updated) {
            throw new AppError(
              409,
              'VERSION_CONFLICT',
              'Import batch was modified concurrently. Refresh and retry.',
            );
          }

          if (payload.importedRowIds && payload.importedRowIds.length > 0) {
            await tx
              .update(dataImportRows)
              .set({ validationStatus: 'IMPORTED' })
              .where(inArray(dataImportRows.id, [...payload.importedRowIds]));
          }

          await tx.insert(dataImportAuditEvents).values({
            batchId: payload.batchId,
            action: payload.action,
            previousStatus: payload.previousStatus,
            newStatus: payload.newStatus,
            actorUserId: payload.actorUserId,
            actorRole: payload.actorRole,
            reason: payload.reason ?? null,
            metadata: payload.resultSummary ? { ...payload.resultSummary } : {},
            occurredAt: new Date(payload.updatedAt),
          });

          return loadDetail(tx, updated);
        });
      } catch (err) {
        throw wrapDatabaseError(err, 'transition data import batch');
      }
    },
  };
}

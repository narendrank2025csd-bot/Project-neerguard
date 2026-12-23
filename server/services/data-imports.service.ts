import crypto from 'node:crypto';
import {
  ALLOWED_IMPORT_TRANSITIONS,
  generateValidationReportCsv,
  parseCsvText,
  validateImportHeaders,
  validateImportRow,
  type DataImportBatchDetailDto,
  type DataImportBatchSummaryDto,
  type DataImportResultSummary,
  type DataReadinessSummaryDto,
  type UploadDataImportInput,
} from '../../shared/data-imports.ts';
import type { UserRole } from '../../shared/enums.ts';
import {
  createInfrastructureAssetSchema,
  recordInfrastructureInspectionSchema,
  recordInfrastructureMaintenanceSchema,
  recordReservoirObservationSchema,
} from '../../shared/infrastructure-intelligence.ts';
import { recordWaterMeasurementSchema } from '../../shared/water-resources.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import {
  createInMemoryDataImportRepository,
  type DataImportRepository,
} from '../db/repositories/data-imports.repository.ts';
import {
  TN_DISTRICT_CODES,
  TN_DISTRICTS_REFERENCE,
} from '../../shared/tn-districts.ts';
import { AppError } from '../middleware/error-handler.ts';
import type { InfrastructureIntelligenceService } from './infrastructure-intelligence.service.ts';

export interface DataImportActor {
  userId: string;
  role: UserRole;
}

const KNOWN_DISTRICT_CODES = new Set(TN_DISTRICT_CODES);

/**
 * Maps legacy deterministic district UUIDs (used in jurisdiction scopes) back
 * to canonical TN district codes without importing demonstration seed datasets.
 */
function districtAliasUuid(code: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`neerguard:SYNTH-TN-DEMO-V1:district:${code.toUpperCase()}`)
    .digest('hex');
  const timeLow = hash.slice(0, 8);
  const timeMid = hash.slice(8, 12);
  const timeHi = `5${hash.slice(13, 16)}`;
  const clockSeq = ((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0');
  const clockRest = hash.slice(18, 20);
  const node = hash.slice(20, 32);
  return `${timeLow}-${timeMid}-${timeHi}-${clockSeq}${clockRest}-${node}`;
}

const DISTRICT_CODE_BY_ALIAS_ID = new Map<string, string>(
  TN_DISTRICTS_REFERENCE.map((d) => [districtAliasUuid(d.code), d.code.toUpperCase()]),
);

function getScopedDistrictCodes(scope: AccessScope): Set<string> | null {
  if (scope.hasStatewideRead) return null;
  const codes = new Set<string>();
  for (const id of scope.districtIds) {
    const upper = id.trim().toUpperCase();
    if (KNOWN_DISTRICT_CODES.has(upper)) {
      codes.add(upper);
      continue;
    }
    const aliased = DISTRICT_CODE_BY_ALIAS_ID.get(id);
    if (aliased) codes.add(aliased);
  }
  return codes;
}

function generateImportRef(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `IMP-TN-${year}-${suffix}`;
}

export class DataImportsService {
  private readonly repository: DataImportRepository;
  private readonly infrastructureService: InfrastructureIntelligenceService;

  constructor(
    infrastructureService: InfrastructureIntelligenceService,
    repository?: DataImportRepository,
  ) {
    this.infrastructureService = infrastructureService;
    this.repository = repository ?? createInMemoryDataImportRepository();
  }

  getPersistenceMode(): 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED' {
    return this.repository.mode;
  }

  private assertScope(scope: AccessScope, batch: DataImportBatchSummaryDto): void {
    if (scope.hasStatewideRead) return;
    if (!batch.districtCode) return;
    const allowed = getScopedDistrictCodes(scope);
    if (allowed && !allowed.has(batch.districtCode.toUpperCase())) {
      throw new AppError(
        403,
        'DISTRICT_SCOPE_DENIED',
        'This import batch belongs to a district outside your authorised scope.',
      );
    }
  }

  async listBatches(scope: AccessScope): Promise<DataImportBatchSummaryDto[]> {
    const all = await this.repository.listAll();
    if (scope.hasStatewideRead) return all;
    const allowed = getScopedDistrictCodes(scope);
    return all.filter(
      (b) => !b.districtCode || (allowed ? allowed.has(b.districtCode.toUpperCase()) : false),
    );
  }

  async getBatchByRef(scope: AccessScope, importRef: string): Promise<DataImportBatchDetailDto> {
    const batch = await this.repository.findByRef(importRef);
    if (!batch) {
      throw new AppError(404, 'IMPORT_NOT_FOUND', 'Data import batch not found.');
    }
    this.assertScope(scope, batch);
    return batch;
  }

  async getValidationReportCsv(scope: AccessScope, importRef: string): Promise<{
    filename: string;
    csv: string;
  }> {
    const batch = await this.getBatchByRef(scope, importRef);
    return {
      filename: `${batch.importRef}-validation-report.csv`,
      csv: generateValidationReportCsv(batch),
    };
  }

  async uploadAndValidate(
    scope: AccessScope,
    actor: DataImportActor,
    input: UploadDataImportInput,
  ): Promise<DataImportBatchDetailDto> {
    const scopedCodes = getScopedDistrictCodes(scope);
    const normalizedDistrict = input.districtCode?.trim().toUpperCase() ?? null;

    if (normalizedDistrict) {
      if (!KNOWN_DISTRICT_CODES.has(normalizedDistrict)) {
        throw new AppError(400, 'INVALID_DISTRICT', `Unknown Tamil Nadu district "${normalizedDistrict}".`);
      }
      if (scopedCodes !== null && !scopedCodes.has(normalizedDistrict)) {
        throw new AppError(
          403,
          'DISTRICT_SCOPE_DENIED',
          `District "${normalizedDistrict}" is outside your authorised jurisdiction.`,
        );
      }
    }

    const parsed = parseCsvText(input.csvContent);
    if (parsed.parseError) {
      throw new AppError(400, 'CSV_PARSE_ERROR', parsed.parseError);
    }

    const missingHeaders = validateImportHeaders(parsed.headers, input.datasetCategory);
    if (missingHeaders.length > 0) {
      throw new AppError(
        400,
        'MISSING_REQUIRED_COLUMNS',
        `CSV is missing required columns: ${missingHeaders.join(', ')}`,
      );
    }

    // Load current registry within statewide read for accurate duplicate/reference validation
    // while strictly flagging cross-district rows as JURISDICTION_DENIED.
    const existingAssetsList = await this.infrastructureService.listAssets(
      { districtIds: [], zoneIds: [], hasStatewideRead: true },
      {},
    );
    const existingAssets = new Map(
      existingAssetsList.map((a) => [
        a.assetRef.toUpperCase(),
        {
          category: a.category,
          dataSource: a.dataSource,
          capacityMcm: a.capacityUnit === 'MCM' ? a.capacityValue : null,
        },
      ]),
    );

    const seenAssetRefsInBatch = new Set<string>();
    const stagedRows = parsed.rows.map((r) => {
      const result = validateImportRow(r.data, {
        datasetCategory: input.datasetCategory,
        sourceClassification: input.sourceClassification,
        knownDistrictCodes: KNOWN_DISTRICT_CODES,
        existingAssets,
        seenAssetRefsInBatch,
        scopedDistrictCodes: scopedCodes,
      });

      return {
        rowNumber: r.rowNumber,
        rawData: r.data,
        normalizedData: result.normalizedData,
        validationStatus: result.validationStatus,
        errors: result.errors,
        warnings: result.warnings,
        isDuplicate: result.isDuplicate,
        approvedForImport: result.validationStatus === 'VALID',
        targetAssetRef: result.targetAssetRef,
      };
    });

    const validCount = stagedRows.filter((r) => r.validationStatus === 'VALID').length;
    const status = validCount > 0 ? 'VALIDATED' : 'FAILED';
    const nowIso = new Date().toISOString();

    return this.repository.createBatch({
      importRef: generateImportRef(),
      datasetCategory: input.datasetCategory,
      originalFilename: input.originalFilename,
      sourceClassification: input.sourceClassification,
      status,
      districtCode: normalizedDistrict,
      uploadedByUserId: actor.userId,
      uploadedByRole: actor.role,
      notes: input.notes ?? null,
      rows: stagedRows,
      auditAction: 'IMPORT_UPLOADED_AND_VALIDATED',
      auditReason:
        status === 'FAILED'
          ? 'Zero valid rows remained after structural and reference validation.'
          : null,
      createdAt: nowIso,
    });
  }

  async toggleRowApproval(
    scope: AccessScope,
    importRef: string,
    rowId: string,
    approvedForImport: boolean,
  ): Promise<DataImportBatchDetailDto> {
    const batch = await this.getBatchByRef(scope, importRef);
    if (batch.status !== 'VALIDATED' && batch.status !== 'PENDING_APPROVAL') {
      throw new AppError(
        409,
        'IMPORT_LOCKED',
        `Rows cannot be modified while batch is in ${batch.status} status.`,
      );
    }
    return this.repository.toggleRowApproval(batch.id, rowId, approvedForImport);
  }

  async submitForApproval(
    scope: AccessScope,
    importRef: string,
    actor: DataImportActor,
    expectedVersion: number,
    notes?: string,
  ): Promise<DataImportBatchDetailDto> {
    const batch = await this.getBatchByRef(scope, importRef);
    if (!ALLOWED_IMPORT_TRANSITIONS[batch.status].includes('PENDING_APPROVAL')) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Cannot submit batch from ${batch.status} to PENDING_APPROVAL.`,
      );
    }
    if (batch.approvedRows <= 0) {
      throw new AppError(
        400,
        'NO_APPROVED_ROWS',
        'Select at least one valid row before submitting for approval.',
      );
    }
    return this.repository.transitionBatchStatus({
      batchId: batch.id,
      expectedVersion,
      previousStatus: batch.status,
      newStatus: 'PENDING_APPROVAL',
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'IMPORT_SUBMITTED_FOR_APPROVAL',
      reason: notes ?? null,
      updatedAt: new Date().toISOString(),
    });
  }

  async approveBatch(
    scope: AccessScope,
    importRef: string,
    actor: DataImportActor,
    expectedVersion: number,
    notes?: string,
  ): Promise<DataImportBatchDetailDto> {
    const batch = await this.getBatchByRef(scope, importRef);
    if (!ALLOWED_IMPORT_TRANSITIONS[batch.status].includes('APPROVED')) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Cannot approve batch from ${batch.status} status.`,
      );
    }
    // Strict separation of duties matching complaint verification
    if (batch.uploadedByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_APPROVAL_FORBIDDEN',
        'Separation of duties: a different authorised officer must approve this import batch.',
      );
    }
    const nowIso = new Date().toISOString();
    return this.repository.transitionBatchStatus({
      batchId: batch.id,
      expectedVersion,
      previousStatus: batch.status,
      newStatus: 'APPROVED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'IMPORT_APPROVED',
      reason: notes ?? null,
      approvedByUserId: actor.userId,
      approvedByRole: actor.role,
      approvedAt: nowIso,
      updatedAt: nowIso,
    });
  }

  async rejectBatch(
    scope: AccessScope,
    importRef: string,
    actor: DataImportActor,
    expectedVersion: number,
    reason: string,
  ): Promise<DataImportBatchDetailDto> {
    const batch = await this.getBatchByRef(scope, importRef);
    if (!ALLOWED_IMPORT_TRANSITIONS[batch.status].includes('REJECTED')) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Cannot reject batch from ${batch.status} status.`,
      );
    }
    return this.repository.transitionBatchStatus({
      batchId: batch.id,
      expectedVersion,
      previousStatus: batch.status,
      newStatus: 'REJECTED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'IMPORT_REJECTED',
      reason,
      rejectionReason: reason,
      updatedAt: new Date().toISOString(),
    });
  }

  async executeImport(
    scope: AccessScope,
    importRef: string,
    actor: DataImportActor,
    expectedVersion: number,
  ): Promise<DataImportBatchDetailDto> {
    const batch = await this.getBatchByRef(scope, importRef);
    if (!ALLOWED_IMPORT_TRANSITIONS[batch.status].includes('IMPORTED')) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Only APPROVED batches can be executed (current status: ${batch.status}).`,
      );
    }

    const candidates = batch.rows.filter(
      (r) => r.validationStatus === 'VALID' && r.approvedForImport && r.normalizedData !== null,
    );
    const skippedCount = batch.rows.length - candidates.length;
    const importedRowIds: string[] = [];
    const errors: string[] = [];
    let unmappedCount = 0;

    for (const row of candidates) {
      try {
        const data = row.normalizedData!;
        if (batch.datasetCategory === 'INFRASTRUCTURE_INSPECTIONS') {
          const parsed = recordInfrastructureInspectionSchema.parse({
            inspectionDate: data.inspectionDate,
            conditionObserved: data.conditionObserved,
            findings: `${String(data.findings)} [Import: ${batch.importRef}]`,
            recommendedAction: data.recommendedAction,
            dataSource: data.dataSource,
          });
          await this.infrastructureService.recordInspection(
            scope,
            String(data.assetRef),
            actor,
            parsed,
          );
        } else if (batch.datasetCategory === 'MAINTENANCE_RECORDS') {
          const baseRemarks = data.remarks ? String(data.remarks) : '';
          const parsed = recordInfrastructureMaintenanceSchema.parse({
            maintenanceType: data.maintenanceType,
            description: data.description,
            maintenanceStatus: data.maintenanceStatus,
            scheduledDate: data.scheduledDate,
            completedDate: data.completedDate ?? null,
            remarks: baseRemarks
              ? `${baseRemarks} [Import: ${batch.importRef}]`
              : `[Import: ${batch.importRef}]`,
          });
          await this.infrastructureService.recordMaintenance(
            scope,
            String(data.assetRef),
            actor,
            parsed,
          );
        } else if (batch.datasetCategory === 'RESERVOIR_OBSERVATIONS') {
          const parsed = recordReservoirObservationSchema.parse({
            recordedAt: data.recordedAt,
            storedVolumeMcm: data.storedVolumeMcm,
            waterLevelM: data.waterLevelM ?? null,
            inflowMld: data.inflowMld ?? null,
            outflowMld: data.outflowMld ?? null,
            dataQuality: data.dataQuality,
            dataSource: batch.sourceClassification,
          });
          await this.infrastructureService.recordReservoirObservation(
            scope,
            String(data.assetRef),
            actor,
            parsed,
          );
        } else if (batch.datasetCategory === 'WATER_RESOURCE_OBSERVATIONS') {
          const parsed = recordWaterMeasurementSchema.parse({
            measurementType: data.measurementType,
            value: data.value,
            unit: data.unit,
            observedAt: data.observedAt,
            dataOrigin: batch.sourceClassification,
            sourceProvider: data.sourceProvider ?? null,
            sourceReference: data.sourceReference ?? null,
            collectionMethod: data.collectionMethod ?? 'CSV_BATCH_IMPORT',
            importBatchRef: batch.importRef,
          });
          await this.infrastructureService.recordWaterObservation(
            scope,
            String(data.assetRef),
            actor,
            parsed,
          );
        } else {
          const parsed = createInfrastructureAssetSchema.parse({
            ...data,
            dataSource: batch.sourceClassification,
          });
          const created = await this.infrastructureService.createAsset(scope, actor, parsed);
          if (created.coordinateStatus === 'UNMAPPED') {
            unmappedCount += 1;
          }
        }
        importedRowIds.push(row.id);
      } catch (err) {
        errors.push(
          `Row ${row.rowNumber} (${row.targetAssetRef ?? 'unknown'}): ${
            err instanceof Error ? err.message : 'Import failed.'
          }`,
        );
      }
    }

    const resultSummary: DataImportResultSummary = {
      importedCount: importedRowIds.length,
      skippedCount,
      failedCount: errors.length,
      unmappedCount,
      errors,
    };

    const finalStatus = importedRowIds.length > 0 ? 'IMPORTED' : 'FAILED';
    const nowIso = new Date().toISOString();

    return this.repository.transitionBatchStatus({
      batchId: batch.id,
      expectedVersion,
      previousStatus: batch.status,
      newStatus: finalStatus,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: finalStatus === 'IMPORTED' ? 'IMPORT_EXECUTED' : 'IMPORT_EXECUTION_FAILED',
      reason:
        finalStatus === 'FAILED'
          ? 'No approved rows could be imported into the infrastructure registry.'
          : null,
      importedAt: nowIso,
      importedRows: importedRowIds.length,
      resultSummary,
      importedRowIds,
      updatedAt: nowIso,
    });
  }

  async getReadinessSummary(scope: AccessScope): Promise<DataReadinessSummaryDto> {
    const [assets, batches] = await Promise.all([
      this.infrastructureService.listAssets(scope, {}),
      this.listBatches(scope),
    ]);

    const verifiedAssetCount = assets.filter((a) => a.dataSource === 'VERIFIED_IMPORT').length;
    const unverifiedImportAssetCount = assets.filter(
      (a) => a.dataSource === 'IMPORTED_UNVERIFIED',
    ).length;
    const manualEntryAssetCount = assets.filter((a) => a.dataSource === 'MANUAL_ENTRY').length;
    const sensorIotAssetCount = assets.filter((a) => a.dataSource === 'SENSOR_IOT').length;
    const syntheticAssetCount = assets.filter((a) => a.dataSource === 'SYNTHETIC_DEMO').length;
    const liveAssetCount = assets.filter((a) => a.dataSource === 'LIVE_OPERATIONAL').length;
    const mappedAssetCount = assets.filter((a) => a.coordinateStatus === 'MAPPED').length;
    const unmappedAssetCount = assets.length - mappedAssetCount;

    // Only explicitly verified imports and live operational assets count toward verified share.
    const verifiedOperationalCount = verifiedAssetCount + liveAssetCount;
    const verifiedSharePct =
      assets.length > 0 ? Math.round((verifiedOperationalCount / assets.length) * 1000) / 10 : 0;

    const reservoirs = assets.filter((a) => a.category === 'RESERVOIR');
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const reservoirsWithRecentData = reservoirs.filter((r) => {
      if (r.reservoirObservations.length === 0) return false;
      const latest = r.reservoirObservations[r.reservoirObservations.length - 1];
      return new Date(latest.recordedAt).getTime() >= thirtyDaysAgoMs;
    }).length;

    const verifiedImports = batches
      .filter(
        (b) =>
          b.status === 'IMPORTED' &&
          (b.sourceClassification === 'VERIFIED_IMPORT' ||
            b.sourceClassification === 'LIVE_OPERATIONAL'),
      )
      .map((b) => b.importedAt)
      .filter((ts): ts is string => ts !== null)
      .sort()
      .reverse();

    const syntheticUpdates = assets
      .filter((a) => a.dataSource === 'SYNTHETIC_DEMO')
      .map((a) => a.updatedAt)
      .sort()
      .reverse();

    const readinessStatus: DataReadinessSummaryDto['readinessStatus'] =
      assets.length === 0
        ? 'NO_DATA'
        : verifiedOperationalCount === 0 && syntheticAssetCount > 0 && unverifiedImportAssetCount === 0 && manualEntryAssetCount === 0 && sensorIotAssetCount === 0
          ? 'DEMONSTRATION_ONLY'
          : verifiedSharePct >= 70
            ? 'OPERATIONAL_READY'
            : 'PARTIALLY_VERIFIED';

    return {
      totalInfrastructureAssets: assets.length,
      verifiedAssetCount,
      unverifiedImportAssetCount,
      manualEntryAssetCount,
      sensorIotAssetCount,
      syntheticAssetCount,
      liveAssetCount,
      mappedAssetCount,
      unmappedAssetCount,
      verifiedSharePct,
      reservoirCount: reservoirs.length,
      reservoirsWithRecentData,
      totalImports: batches.length,
      pendingApprovalCount: batches.filter((b) => b.status === 'PENDING_APPROVAL').length,
      approvedAwaitingImportCount: batches.filter((b) => b.status === 'APPROVED').length,
      importedCount: batches.filter((b) => b.status === 'IMPORTED').length,
      rejectedCount: batches.filter((b) => b.status === 'REJECTED').length,
      latestVerifiedImportAt: verifiedImports[0] ?? null,
      latestSyntheticUpdateAt: syntheticUpdates[0] ?? null,
      scadaIntegrationStatus: 'NOT_CONNECTED',
      persistenceMode: this.repository.mode,
      readinessStatus,
    };
  }
}

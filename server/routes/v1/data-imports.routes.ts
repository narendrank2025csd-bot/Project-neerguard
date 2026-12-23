import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  approveDataImportSchema,
  DATA_IMPORT_DATASET_CATEGORIES,
  executeDataImportSchema,
  generateCsvTemplate,
  rejectDataImportSchema,
  submitDataImportSchema,
  toggleImportRowApprovalSchema,
  uploadDataImportSchema,
  type DataImportDatasetCategory,
} from '../../../shared/data-imports.ts';
import { PERMISSIONS, hasPermission, type Permission } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import {
  GOVERNMENT_DATA_PROVIDERS,
  nwdpDiscoverQuerySchema,
  nwdpPreviewQuerySchema,
  nwdpStageRequestSchema,
} from '../../../shared/government-data-providers.ts';
import type { DataImportsService } from '../../services/data-imports.service.ts';
import { NwdpCkanService } from '../../services/nwdp-ckan.service.ts';
import type { SecurityAuditRecorder } from '../../services/permissions.service.ts';

/**
 * Stage 14 Verified Water Data Integration API (`/api/v1/data-imports`).
 * Access policy (zero changes to shared/permissions.ts):
 *   - Read / preview / report / readiness / template: GIS_READ (GOV_ADMIN & ENGINEER scoped)
 *   - Upload / row toggle / submit / execute import: WATER_BALANCE_WRITE (ENGINEER scoped)
 *   - Approve / Reject batch: INSPECTIONS_CLOSE (GOV_ADMIN & ENGINEER, with strict separation of duties)
 *   - SYSTEM_ADMIN and FIELD_OFFICER receive 403 Forbidden.
 */
export function createDataImportsRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  dataImportsService: DataImportsService;
  auditRecorder: SecurityAuditRecorder;
  nwdpService?: NwdpCkanService;
}): Router {
  const router = Router();
  const nwdpService = deps.nwdpService ?? new NwdpCkanService();
  const authenticate = createAuthenticateMiddleware(deps.tokenVerifier, deps.auditRecorder);
  const requireApprovedUser = createRequireApprovedUserMiddleware(
    deps.authService,
    deps.auditRecorder,
  );
  const { requirePermission } = createAuthorizeHelpers(deps.auditRecorder);

  router.use(authenticate, requireApprovedUser);

  const requireAnyPermission =
    (...perms: Permission[]) =>
    async (req: Request, _res: Response, next: NextFunction) => {
      const role = req.currentUser?.role ?? null;
      if (!perms.some((p) => hasPermission(role, p))) {
        await deps.auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: role ?? 'UNASSIGNED',
          action: 'DATA_IMPORT_PERMISSION_DENIED',
          resourceType: 'data_import_batches',
          resourceId: typeof req.params.importRef === 'string' ? req.params.importRef : null,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
        });
        next(new AppError(403, 'FORBIDDEN', 'Your role cannot perform this import action.'));
        return;
      }
      next();
    };

  const getScope = (req: Request) => {
    if (!req.accessScope) throw new AppError(403, 'SCOPE_MISSING', 'Access scope unavailable.');
    return req.accessScope;
  };

  const getActor = (req: Request) => {
    if (!req.currentUser?.role) throw new AppError(403, 'ROLE_MISSING', 'Active role required.');
    return { userId: req.currentUser.id, role: req.currentUser.role };
  };

  const auditAction = async (
    req: Request,
    action: string,
    resourceId: string | null,
    outcome: 'ALLOW' | 'DENY',
    metadata: Record<string, unknown> = {},
  ) => {
    await deps.auditRecorder.record({
      actorUserId: req.currentUser?.id ?? null,
      actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
      action,
      resourceType: 'data_import_batches',
      resourceId,
      outcome,
      requestId: req.requestId ?? null,
      ipAddress: req.ip ?? null,
      metadataJson: metadata,
    });
  };

  router.get('/readiness', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    try {
      const data = await deps.dataImportsService.getReadinessSummary(getScope(req));
      res.status(200).json({
        data,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin:
            data.readinessStatus === 'DEMONSTRATION_ONLY'
              ? 'SYNTHETIC_DEMO'
              : data.readinessStatus === 'NO_DATA'
                ? 'SYSTEM'
                : data.readinessStatus === 'PARTIALLY_VERIFIED'
                  ? 'MIXED'
                  : 'VERIFIED_IMPORT',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/templates/:category',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const category = String(req.params.category).toUpperCase() as DataImportDatasetCategory;
        if (!DATA_IMPORT_DATASET_CATEGORIES.includes(category)) {
          throw new AppError(400, 'INVALID_CATEGORY', 'Unknown dataset category.');
        }
        const csv = generateCsvTemplate(category);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="neerguard-${category.toLowerCase()}-template.csv"`,
        );
        res.status(200).send(csv);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/batches', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    try {
      const data = await deps.dataImportsService.listBatches(getScope(req));
      res.status(200).json({
        data,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/batches/:importRef',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const data = await deps.dataImportsService.getBatchByRef(
          getScope(req),
          String(req.params.importRef),
        );
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/batches/:importRef/report',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const { filename, csv } = await deps.dataImportsService.getValidationReportCsv(
          getScope(req),
          String(req.params.importRef),
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.status(200).send(csv);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/batches',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      try {
        const parsed = uploadDataImportSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid data import payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.uploadAndValidate(
          getScope(req),
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'DATA_IMPORT_UPLOADED', data.importRef, 'ALLOW', {
          category: data.datasetCategory,
          sourceClassification: data.sourceClassification,
          totalRows: data.totalRows,
          validRows: data.validRows,
          invalidRows: data.invalidRows,
          duplicateRows: data.duplicateRows,
        });
        res.status(201).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/batches/:importRef/rows/:rowId',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      try {
        const parsed = toggleImportRowApprovalSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid row approval payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.toggleRowApproval(
          getScope(req),
          String(req.params.importRef),
          String(req.params.rowId),
          parsed.data.approvedForImport,
        );
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/batches/:importRef/submit',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      try {
        const parsed = submitDataImportSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid submit import payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.submitForApproval(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.data.expectedVersion,
          parsed.data.notes,
        );
        await auditAction(req, 'DATA_IMPORT_SUBMITTED', data.importRef, 'ALLOW', {
          approvedRows: data.approvedRows,
        });
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/batches/:importRef/approve',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      try {
        const parsed = approveDataImportSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid approve import payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.approveBatch(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.data.expectedVersion,
          parsed.data.notes,
        );
        await auditAction(req, 'DATA_IMPORT_APPROVED', data.importRef, 'ALLOW');
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/batches/:importRef/reject',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      try {
        const parsed = rejectDataImportSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid reject import payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.rejectBatch(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.data.expectedVersion,
          parsed.data.reason,
        );
        await auditAction(req, 'DATA_IMPORT_REJECTED', data.importRef, 'ALLOW', {
          reason: parsed.data.reason,
        });
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/batches/:importRef/execute',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      try {
        const parsed = executeDataImportSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid execute import payload.', parsed.error.issues));
          return;
        }
        const data = await deps.dataImportsService.executeImport(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.data.expectedVersion,
        );
        await auditAction(req, 'DATA_IMPORT_EXECUTED', data.importRef, 'ALLOW', {
          importedRows: data.importedRows,
          status: data.status,
        });
        res.status(200).json({
          data,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: data.sourceClassification,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // --- Phase 6: Official Government Water Data Sources & Live NWDP CKAN Discovery ---

  router.get('/gov-sources', requirePermission(PERMISSIONS.GIS_READ), (req, res) => {
    res.status(200).json({
      data: {
        providers: GOVERNMENT_DATA_PROVIDERS,
        verifiedNwdpCatalog: nwdpService.getVerifiedCatalog(),
        activeOpenDataProviders: GOVERNMENT_DATA_PROVIDERS.filter(
          (p) => p.verificationStatus === 'ACTIVE_OPEN_DATA',
        ).length,
        persistenceMode: deps.dataImportsService.getPersistenceMode(),
      },
      meta: {
        requestId: req.requestId ?? 'unknown',
        generatedAt: new Date().toISOString(),
        dataOrigin: 'SYSTEM',
      },
    });
  });

  router.get(
    '/gov-sources/nwdp/discover',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      const parsed = nwdpDiscoverQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', 'Invalid discovery query parameters.', parsed.error.issues));
        return;
      }
      try {
        const result = await nwdpService.discoverDatasets(parsed.data.q, parsed.data.rows);
        await auditAction(req, 'GOV_SOURCE_NWDP_DISCOVER', 'nwdp.nwic.gov.in', 'ALLOW', {
          query: parsed.data.q,
          returned: result.datasets.length,
        });
        res.status(200).json({
          data: result,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/gov-sources/nwdp/datasets/:datasetId',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const result = await nwdpService.inspectDataset(String(req.params.datasetId ?? ''));
        res.status(200).json({
          data: result,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/gov-sources/nwdp/preview',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      const parsed = nwdpPreviewQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', 'Invalid NWDP preview parameters.', parsed.error.issues));
        return;
      }
      try {
        const result = await nwdpService.fetchPreview(parsed.data);
        await auditAction(req, 'GOV_SOURCE_NWDP_PREVIEW', parsed.data.datasetKey, 'ALLOW', {
          fetchedCount: result.fetchedCount,
          validCount: result.validCount,
        });
        res.status(200).json({
          data: result,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'IMPORTED_UNVERIFIED',
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/gov-sources/nwdp/stage',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const parsed = nwdpStageRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', 'Invalid NWDP staging request.', parsed.error.issues));
        return;
      }
      try {
        const preview = await nwdpService.fetchPreview(parsed.data);
        const csvContent = nwdpService.buildWaterObservationsCsv(preview);
        const safeName = `${preview.dataset.datasetKey}-offset-${parsed.data.offset}.csv`.replace(
          /[^a-zA-Z0-9._-]/g,
          '_',
        );
        // Always stage fetched government API rows as IMPORTED_UNVERIFIED; never auto-publish.
        const batch = await deps.dataImportsService.uploadAndValidate(
          getScope(req),
          getActor(req),
          {
            datasetCategory: 'WATER_RESOURCE_OBSERVATIONS',
            originalFilename: safeName,
            sourceClassification: 'IMPORTED_UNVERIFIED',
            csvContent,
            notes:
              parsed.data.notes ??
              `Staged from live NWDP CKAN API (${preview.dataset.ckanPackageId}, offset=${parsed.data.offset}).`,
          },
        );
        await auditAction(req, 'GOV_SOURCE_NWDP_STAGED', batch.importRef, 'ALLOW', {
          datasetKey: preview.dataset.datasetKey,
          fetchedCount: preview.fetchedCount,
          validRows: batch.validRows,
          invalidRows: batch.invalidRows,
        });
        res.status(201).json({
          data: { batch, previewSummary: { upstreamTotalRecords: preview.upstreamTotalRecords, fetchedCount: preview.fetchedCount, unmappedDistrictCount: preview.unmappedDistrictCount } },
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'IMPORTED_UNVERIFIED',
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

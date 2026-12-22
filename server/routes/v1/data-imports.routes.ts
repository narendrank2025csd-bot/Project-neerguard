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
import type { DataImportsService } from '../../services/data-imports.service.ts';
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
}): Router {
  const router = Router();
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
        const parsed = uploadDataImportSchema.parse(req.body);
        const data = await deps.dataImportsService.uploadAndValidate(
          getScope(req),
          getActor(req),
          parsed,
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
        const parsed = toggleImportRowApprovalSchema.parse(req.body);
        const data = await deps.dataImportsService.toggleRowApproval(
          getScope(req),
          String(req.params.importRef),
          String(req.params.rowId),
          parsed.approvedForImport,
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
        const parsed = submitDataImportSchema.parse(req.body);
        const data = await deps.dataImportsService.submitForApproval(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.expectedVersion,
          parsed.notes,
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
        const parsed = approveDataImportSchema.parse(req.body);
        const data = await deps.dataImportsService.approveBatch(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.expectedVersion,
          parsed.notes,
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
        const parsed = rejectDataImportSchema.parse(req.body);
        const data = await deps.dataImportsService.rejectBatch(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.expectedVersion,
          parsed.reason,
        );
        await auditAction(req, 'DATA_IMPORT_REJECTED', data.importRef, 'ALLOW', {
          reason: parsed.reason,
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
        const parsed = executeDataImportSchema.parse(req.body);
        const data = await deps.dataImportsService.executeImport(
          getScope(req),
          String(req.params.importRef),
          getActor(req),
          parsed.expectedVersion,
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

  return router;
}

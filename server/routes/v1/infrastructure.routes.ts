import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  createInfrastructureAssetSchema,
  infrastructureFilterQuerySchema,
  linkIncidentAssetSchema,
  recordInfrastructureInspectionSchema,
  recordInfrastructureMaintenanceSchema,
  recordReservoirObservationSchema,
  updateInfrastructureAssetSchema,
  updateInfrastructureStatusSchema,
} from '../../../shared/infrastructure-intelligence.ts';
import {
  publishRecordSchema,
  recordWaterMeasurementSchema,
  toggleResourceActiveSchema,
  unpublishRecordSchema,
  verifyRecordSchema,
} from '../../../shared/water-resources.ts';
import { PERMISSIONS, hasPermission, type Permission } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { InfrastructureIntelligenceService } from '../../services/infrastructure-intelligence.service.ts';
import type { SecurityAuditRecorder } from '../../services/permissions.service.ts';

/**
 * Stage 13 Water Infrastructure Intelligence API (`/api/v1/infrastructure`).
 * Strictly authenticated & server-authorised:
 *   - Read endpoints: GIS_READ (GOV_ADMIN statewide/scoped, ENGINEER scoped)
 *   - Asset creation / edit / status / reservoir readings: WATER_BALANCE_WRITE (ENGINEER scoped)
 *   - Field inspections / maintenance records: WATER_BALANCE_WRITE or INSPECTIONS_EXECUTE
 *   - Incident links (complaints & leakage): WATER_BALANCE_WRITE, INSPECTIONS_ASSIGN, INSPECTIONS_CLOSE, or LEAKAGE_TRIAGE
 *   - SYSTEM_ADMIN receives 403 Forbidden across all endpoints.
 */
export function createInfrastructureIntelligenceRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  infrastructureService: InfrastructureIntelligenceService;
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
          action: 'INFRASTRUCTURE_PERMISSION_DENIED',
          resourceType: 'infrastructure_registry_assets',
          resourceId: typeof req.params.assetRef === 'string' ? req.params.assetRef : null,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { requiredAny: perms },
        });
        next(
          new AppError(
            403,
            'INSUFFICIENT_PERMISSION',
            'You do not have permission to perform this infrastructure action.',
          ),
        );
        return;
      }
      next();
    };

  const makeMeta = (req: Request) => {
    const mode = deps.infrastructureService.getPersistenceMode();
    return {
      requestId: req.requestId ?? 'unknown',
      generatedAt: new Date().toISOString(),
      dataOrigin:
        mode === 'POSTGRES'
          ? ('IMPORTED_OPERATIONAL' as const)
          : mode === 'IN_MEMORY_DEMO'
            ? ('SYNTHETIC_DEMO' as const)
            : ('SYSTEM' as const),
    };
  };

  const getActor = (req: Request) => ({
    userId: req.currentUser!.id,
    role: req.currentUser!.role!,
  });

  const auditAction = async (
    req: Request,
    action: string,
    resourceId: string,
    outcome: 'ALLOW' | 'DENY',
    metadataJson?: Record<string, unknown>,
  ) => {
    await deps.auditRecorder.record({
      actorUserId: req.currentUser?.id ?? null,
      actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
      action,
      resourceType: 'infrastructure_registry_assets',
      resourceId,
      outcome,
      requestId: req.requestId ?? null,
      ipAddress: req.ip ?? null,
      metadataJson,
    });
  };

  router.get('/overview', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    const parsed = infrastructureFilterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', parsed.error.issues));
      return;
    }
    try {
      const data = await deps.infrastructureService.getOverview(req.accessScope!, parsed.data);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assets', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    const parsed = infrastructureFilterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid asset filter parameters.', parsed.error.issues));
      return;
    }
    try {
      const data = await deps.infrastructureService.listAssets(req.accessScope!, parsed.data);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/map-features', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    const parsed = infrastructureFilterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid map filter parameters.', parsed.error.issues));
      return;
    }
    try {
      const data = await deps.infrastructureService.getMapFeatures(req.accessScope!, parsed.data);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reservoirs', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    try {
      const data = await deps.infrastructureService.getReservoirs(req.accessScope!);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/facilities', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    try {
      const data = await deps.infrastructureService.getFacilities(req.accessScope!);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/assets/:assetRef', requirePermission(PERMISSIONS.GIS_READ), async (req, res, next) => {
    const assetRef = String(req.params.assetRef ?? '').trim();
    try {
      const data = await deps.infrastructureService.getAssetByRef(req.accessScope!, assetRef);
      res.status(200).json({ data, meta: makeMeta(req) });
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 403) {
        await auditAction(req, 'INFRASTRUCTURE_ACCESS_DENIED', assetRef, 'DENY');
      }
      next(err);
    }
  });

  router.post(
    '/assets',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const parsed = createInfrastructureAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Please check the infrastructure asset fields and try again.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.createAsset(
          req.accessScope!,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_ASSET_CREATED', data.assetRef, 'ALLOW', {
          category: data.category,
          districtCode: data.districtCode,
          dataSource: data.dataSource,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/assets/:assetRef',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = updateInfrastructureAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid infrastructure asset update payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.updateAsset(
          req.accessScope!,
          assetRef,
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_ASSET_UPDATED', data.assetRef, 'ALLOW', {
          rowVersion: data.rowVersion,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/status',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = updateInfrastructureStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid infrastructure status update payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.updateAssetStatus(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_STATUS_CHANGED', data.assetRef, 'ALLOW', {
          operationalStatus: data.operationalStatus,
          conditionStatus: data.conditionStatus,
          reason: parsed.data.reason,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/inspections',
    requireAnyPermission(PERMISSIONS.WATER_BALANCE_WRITE, PERMISSIONS.INSPECTIONS_EXECUTE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = recordInfrastructureInspectionSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid inspection payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.recordInspection(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_INSPECTION_RECORDED', data.assetRef, 'ALLOW', {
          conditionObserved: parsed.data.conditionObserved,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/maintenance',
    requireAnyPermission(PERMISSIONS.WATER_BALANCE_WRITE, PERMISSIONS.INSPECTIONS_EXECUTE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = recordInfrastructureMaintenanceSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid maintenance record payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.recordMaintenance(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_MAINTENANCE_RECORDED', data.assetRef, 'ALLOW', {
          maintenanceType: parsed.data.maintenanceType,
          maintenanceStatus: parsed.data.maintenanceStatus,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/reservoir-observations',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = recordReservoirObservationSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid reservoir observation payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.recordReservoirObservation(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'RESERVOIR_OBSERVATION_RECORDED', data.assetRef, 'ALLOW', {
          storedVolumeMcm: parsed.data.storedVolumeMcm,
          dataQuality: parsed.data.dataQuality,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/links',
    requireAnyPermission(
      PERMISSIONS.WATER_BALANCE_WRITE,
      PERMISSIONS.INSPECTIONS_ASSIGN,
      PERMISSIONS.INSPECTIONS_CLOSE,
      PERMISSIONS.LEAKAGE_TRIAGE,
    ),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = linkIncidentAssetSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid incident link payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.linkIncident(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'INFRASTRUCTURE_INCIDENT_LINKED', data.assetRef, 'ALLOW', {
          incidentType: parsed.data.incidentType,
          incidentRef: parsed.data.incidentRef,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/assets/:assetRef/links/:linkId',
    requireAnyPermission(
      PERMISSIONS.WATER_BALANCE_WRITE,
      PERMISSIONS.INSPECTIONS_ASSIGN,
      PERMISSIONS.INSPECTIONS_CLOSE,
      PERMISSIONS.LEAKAGE_TRIAGE,
    ),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const linkId = String(req.params.linkId ?? '').trim();
      try {
        const data = await deps.infrastructureService.unlinkIncident(
          req.accessScope!,
          assetRef,
          linkId,
        );
        await auditAction(req, 'INFRASTRUCTURE_INCIDENT_UNLINKED', data.assetRef, 'ALLOW', {
          linkId,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  // --- Phase 5: Water Resource Management, 38-District Summary & 3-Stage Workflow ---

  router.get(
    '/districts/summary',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const data = await deps.infrastructureService.getDistrictSummary(req.accessScope!, search);
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/verification-queue',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const data = await deps.infrastructureService.getVerificationQueue(req.accessScope!);
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/publication-overview',
    requirePermission(PERMISSIONS.GIS_READ),
    async (req, res, next) => {
      try {
        const data = await deps.infrastructureService.getPublicationOverview(req.accessScope!);
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/active',
    requirePermission(PERMISSIONS.WATER_BALANCE_WRITE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = toggleResourceActiveSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid activation status payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.setAssetActive(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(
          req,
          parsed.data.isActive ? 'WATER_RESOURCE_ACTIVATED' : 'WATER_RESOURCE_DEACTIVATED',
          data.assetRef,
          'ALLOW',
          { isActive: parsed.data.isActive, reason: parsed.data.reason },
        );
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/verify',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_VERIFY, PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = verifyRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid verification payload.', parsed.error.issues),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.verifyAsset(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(
          req,
          parsed.data.decision === 'VERIFIED'
            ? 'WATER_RESOURCE_VERIFIED'
            : 'WATER_RESOURCE_REJECTED',
          data.assetRef,
          'ALLOW',
          { decision: parsed.data.decision, note: parsed.data.note ?? null },
        );
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'SELF_VERIFICATION_FORBIDDEN') {
          await auditAction(req, 'WATER_RESOURCE_SELF_VERIFY_DENIED', assetRef, 'DENY');
        }
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/publish',
    requirePermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = publishRecordSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid publication payload.', parsed.error.issues),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.publishAsset(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'WATER_RESOURCE_PUBLISHED', data.assetRef, 'ALLOW', {
          note: parsed.data.note ?? null,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'SELF_PUBLICATION_FORBIDDEN') {
          await auditAction(req, 'WATER_RESOURCE_SELF_PUBLISH_DENIED', assetRef, 'DENY');
        }
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/unpublish',
    requirePermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = unpublishRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Provide a reason for unpublishing this resource.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const data = await deps.infrastructureService.unpublishAsset(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'WATER_RESOURCE_UNPUBLISHED', data.assetRef, 'ALLOW', {
          note: parsed.data.note,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/assets/:assetRef/observations',
    requireAnyPermission(PERMISSIONS.WATER_BALANCE_WRITE, PERMISSIONS.INSPECTIONS_EXECUTE),
    async (req, res, next) => {
      const assetRef = String(req.params.assetRef ?? '').trim();
      const parsed = recordWaterMeasurementSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            parsed.error.issues[0]?.message ?? 'Invalid water measurement payload.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const result = await deps.infrastructureService.recordWaterObservation(
          req.accessScope!,
          assetRef,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'WATER_OBSERVATION_SUBMITTED', result.asset.assetRef, 'ALLOW', {
          observationId: result.observation.id,
          measurementType: result.observation.measurementType,
          unit: result.observation.unit,
          dataOrigin: result.observation.dataOrigin,
          isCorrection: Boolean(result.observation.supersedesObservationId),
        });
        res.status(201).json({ data: result, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/observations/:observationId/verify',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_VERIFY, PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const observationId = String(req.params.observationId ?? '').trim();
      const parsed = verifyRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid verification payload.', parsed.error.issues),
        );
        return;
      }
      try {
        const result = await deps.infrastructureService.verifyWaterObservation(
          req.accessScope!,
          observationId,
          getActor(req),
          parsed.data,
        );
        await auditAction(
          req,
          parsed.data.decision === 'VERIFIED'
            ? 'WATER_OBSERVATION_VERIFIED'
            : 'WATER_OBSERVATION_REJECTED',
          result.asset.assetRef,
          'ALLOW',
          { observationId, decision: parsed.data.decision },
        );
        res.status(200).json({ data: result, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'SELF_VERIFICATION_FORBIDDEN') {
          await auditAction(req, 'WATER_OBSERVATION_SELF_VERIFY_DENIED', observationId, 'DENY');
        }
        next(err);
      }
    },
  );

  router.post(
    '/observations/:observationId/publish',
    requirePermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const observationId = String(req.params.observationId ?? '').trim();
      const parsed = publishRecordSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid publication payload.', parsed.error.issues),
        );
        return;
      }
      try {
        const result = await deps.infrastructureService.publishWaterObservation(
          req.accessScope!,
          observationId,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'WATER_OBSERVATION_PUBLISHED', result.asset.assetRef, 'ALLOW', {
          observationId,
        });
        res.status(200).json({ data: result, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'SELF_PUBLICATION_FORBIDDEN') {
          await auditAction(req, 'WATER_OBSERVATION_SELF_PUBLISH_DENIED', observationId, 'DENY');
        }
        next(err);
      }
    },
  );

  router.post(
    '/observations/:observationId/unpublish',
    requirePermission(PERMISSIONS.INSPECTIONS_CLOSE),
    async (req, res, next) => {
      const observationId = String(req.params.observationId ?? '').trim();
      const parsed = unpublishRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Provide a reason for unpublishing this observation.',
            parsed.error.issues,
          ),
        );
        return;
      }
      try {
        const result = await deps.infrastructureService.unpublishWaterObservation(
          req.accessScope!,
          observationId,
          getActor(req),
          parsed.data,
        );
        await auditAction(req, 'WATER_OBSERVATION_UNPUBLISHED', result.asset.assetRef, 'ALLOW', {
          observationId,
          note: parsed.data.note,
        });
        res.status(200).json({ data: result, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

import { Router } from 'express';
import { PERMISSIONS } from '../../../shared/permissions.ts';
import {
  anomalyQuerySchema,
  recomputeWaterBalanceSchema,
  waterIntelligenceQuerySchema,
} from '../../../shared/water-intelligence.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import {
  checkDistrictAccess,
  type SecurityAuditRecorder,
} from '../../services/permissions.service.ts';
import type { WaterIntelligenceService } from '../../services/water-intelligence.service.ts';

/**
 * Stage 7 Water Intelligence API routes.
 * RBAC:
 *   - GET endpoints: WATER_BALANCE_READ (GOV_ADMIN read-only, ENGINEER scoped)
 *   - POST /recompute: WATER_BALANCE_WRITE (ENGINEER scoped only)
 *   - FIELD_OFFICER and SYSTEM_ADMIN receive 403 Forbidden.
 */
export function createWaterIntelligenceRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  waterIntelligenceService: WaterIntelligenceService;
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

  const parseReadQuery = async (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    next: Parameters<Parameters<typeof router.get>[1]>[2],
  ) => {
    const parsed = waterIntelligenceQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid Water Intelligence query parameters.',
          parsed.error.issues,
        ),
      );
      return null;
    }
    if (parsed.data.districtId && !checkDistrictAccess(req.accessScope!, parsed.data.districtId)) {
      await deps.auditRecorder.record({
        actorUserId: req.currentUser?.id ?? null,
        actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
        action: 'WATER_INTELLIGENCE_DISTRICT_DENIED',
        resourceType: 'districts',
        resourceId: parsed.data.districtId,
        outcome: 'DENY',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
      });
      next(
        new AppError(
          403,
          'DISTRICT_ACCESS_DENIED',
          'You are not authorised to view water intelligence for this district.',
        ),
      );
      return null;
    }
    return parsed.data;
  };

  const makeMeta = (req: Parameters<Parameters<typeof router.get>[1]>[0], dataOrigin: 'SYSTEM' | 'MIXED' | 'NONE' | string) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin: dataOrigin === 'NONE' ? 'SYSTEM' : dataOrigin,
  });

  router.get('/overview', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getOverview(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.distribution.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/distribution', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getDistribution(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/consumption', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getConsumption(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/nrw', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getNrw(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/supply-demand', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getSupplyDemand(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/anomalies', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const parsed = anomalyQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid anomaly query parameters.',
            parsed.error.issues,
          ),
        );
        return;
      }
      if (parsed.data.districtId && !checkDistrictAccess(req.accessScope!, parsed.data.districtId)) {
        await deps.auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
          action: 'WATER_INTELLIGENCE_DISTRICT_DENIED',
          resourceType: 'districts',
          resourceId: parsed.data.districtId,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
        });
        next(
          new AppError(
            403,
            'DISTRICT_ACCESS_DENIED',
            'You are not authorised to view anomalies for this district.',
          ),
        );
        return;
      }
      const data = await deps.waterIntelligenceService.getAnomalies(req.accessScope!, parsed.data);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/data-quality', requirePermission(PERMISSIONS.WATER_BALANCE_READ), async (req, res, next) => {
    try {
      const query = await parseReadQuery(req, next);
      if (!query) return;
      const data = await deps.waterIntelligenceService.getDataQuality(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/recompute', requirePermission(PERMISSIONS.WATER_BALANCE_WRITE), async (req, res, next) => {
    try {
      const parsed = recomputeWaterBalanceSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid water balance recomputation request body.',
            parsed.error.issues,
          ),
        );
        return;
      }

      const data = await deps.waterIntelligenceService.recompute({
        scope: req.accessScope!,
        actorUserId: req.currentUser!.id,
        actorRoleSnapshot: req.currentUser!.role ?? 'UNASSIGNED',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
        input: parsed.data,
      });

      const hasConflict = data.outcomes.some((o) => o.status === 'CONFLICT');
      res.status(hasConflict ? 409 : 200).json({
        data,
        meta: makeMeta(req, 'SYSTEM'),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import {
  geographicDataQualityQuerySchema,
  geographicDistrictsQuerySchema,
  geographicInfrastructureQuerySchema,
  geographicLeakageHotspotsQuerySchema,
  geographicOverviewQuerySchema,
  geographicWaterOverlaysQuerySchema,
  geographicZonesQuerySchema,
} from '../../../shared/geographic-intelligence.ts';
import { PERMISSIONS } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { GeographicIntelligenceService } from '../../services/geographic-intelligence.service.ts';
import {
  checkDistrictAccess,
  checkZoneAccess,
  type SecurityAuditRecorder,
} from '../../services/permissions.service.ts';

/**
 * Stage 9 Geographic Intelligence API routes (`/api/v1/geographic`).
 * Read-only module:
 *   - Base permission: GIS_READ (GOV_ADMIN statewide/scoped, ENGINEER scoped)
 *   - /leakage-hotspots: GIS_READ + LEAKAGE_READ
 *   - /water-overlays: GIS_READ + WATER_BALANCE_READ
 *   - FIELD_OFFICER and SYSTEM_ADMIN receive 403 Forbidden.
 */
export function createGeographicIntelligenceRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  geographicService: GeographicIntelligenceService;
  auditRecorder: SecurityAuditRecorder;
  resolveZoneParentDistrict?: (zoneId: string) => Promise<string | undefined>;
}): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.tokenVerifier, deps.auditRecorder);
  const requireApprovedUser = createRequireApprovedUserMiddleware(
    deps.authService,
    deps.auditRecorder,
  );
  const { requirePermission } = createAuthorizeHelpers(deps.auditRecorder);

  router.use(authenticate, requireApprovedUser, requirePermission(PERMISSIONS.GIS_READ));

  const makeMeta = (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    dataOrigin: string = 'SYSTEM',
  ) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin: dataOrigin === 'NONE' ? 'SYSTEM' : dataOrigin,
  });

  async function validateAndAuthorizeQuery<
    T extends { districtId?: string; zoneId?: string },
  >(
    schema: z.ZodType<T>,
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    next: Parameters<Parameters<typeof router.get>[1]>[2],
  ): Promise<T | null> {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid Geographic Intelligence query parameters.',
          parsed.error.issues,
        ),
      );
      return null;
    }

    const scope = req.accessScope!;
    if (parsed.data.districtId && !checkDistrictAccess(scope, parsed.data.districtId)) {
      await deps.auditRecorder.record({
        actorUserId: req.currentUser?.id ?? null,
        actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
        action: 'GIS_ACCESS_DENIED',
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
          'You are not authorised to view geographic intelligence for this district.',
        ),
      );
      return null;
    }

    if (parsed.data.zoneId) {
      const parentDistrictId = deps.resolveZoneParentDistrict
        ? await deps.resolveZoneParentDistrict(parsed.data.zoneId)
        : undefined;
      if (!checkZoneAccess(scope, parsed.data.zoneId, parentDistrictId)) {
        await deps.auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
          action: 'GIS_ACCESS_DENIED',
          resourceType: 'distribution_zones',
          resourceId: parsed.data.zoneId,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
        });
        next(
          new AppError(
            403,
            'ZONE_ACCESS_DENIED',
            'You are not authorised to view geographic intelligence for this zone.',
          ),
        );
        return null;
      }
    }

    return parsed.data;
  }

  router.get('/overview', async (req, res, next) => {
    try {
      const query = await validateAndAuthorizeQuery(geographicOverviewQuerySchema, req, next);
      if (!query) return;
      const data = await deps.geographicService.getOverview(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/districts', async (req, res, next) => {
    try {
      const query = await validateAndAuthorizeQuery(geographicDistrictsQuerySchema, req, next);
      if (!query) return;
      const data = await deps.geographicService.getDistricts(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/zones', async (req, res, next) => {
    try {
      const query = await validateAndAuthorizeQuery(geographicZonesQuerySchema, req, next);
      if (!query) return;
      const data = await deps.geographicService.getZones(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/infrastructure', async (req, res, next) => {
    try {
      const query = await validateAndAuthorizeQuery(
        geographicInfrastructureQuerySchema,
        req,
        next,
      );
      if (!query) return;
      const data = await deps.geographicService.getInfrastructure(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/leakage-hotspots',
    requirePermission(PERMISSIONS.LEAKAGE_READ),
    async (req, res, next) => {
      try {
        const query = await validateAndAuthorizeQuery(
          geographicLeakageHotspotsQuerySchema,
          req,
          next,
        );
        if (!query) return;
        const data = await deps.geographicService.getLeakageHotspots(req.accessScope!, query);
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/water-overlays',
    requirePermission(PERMISSIONS.WATER_BALANCE_READ),
    async (req, res, next) => {
      try {
        const query = await validateAndAuthorizeQuery(
          geographicWaterOverlaysQuerySchema,
          req,
          next,
        );
        if (!query) return;
        const data = await deps.geographicService.getWaterOverlays(req.accessScope!, query);
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/data-quality', async (req, res, next) => {
    try {
      const query = await validateAndAuthorizeQuery(geographicDataQualityQuerySchema, req, next);
      if (!query) return;
      const data = await deps.geographicService.getDataQuality(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

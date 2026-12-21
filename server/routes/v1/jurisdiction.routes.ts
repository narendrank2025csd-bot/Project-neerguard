import { Router } from 'express';
import { PERMISSIONS } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import { createScopeGuards } from '../../middleware/resolve-scope.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../../services/permissions.service.ts';

/**
 * Jurisdiction-protected API boundary endpoints demonstrating server-side
 * RBAC + district/zone isolation against IDOR and manipulated parameters.
 * Operational data loaders are implemented in Stages 6–10.
 */
export function createJurisdictionGuardRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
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
  const { requireDistrictAccess, requireZoneAccess } = createScopeGuards(deps.auditRecorder);

  router.get(
    '/districts/:districtId/access-check',
    authenticate,
    requireApprovedUser,
    requirePermission(PERMISSIONS.DISTRICTS_COMPARE),
    requireDistrictAccess('districtId'),
    (req, res) => {
      res.status(200).json({
        data: {
          districtId: req.params.districtId,
          authorized: true,
          note: 'Jurisdiction access verified. Operational analytics implemented in Stage 6.',
        },
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
    },
  );

  router.get(
    '/zones/:zoneId/access-check',
    authenticate,
    requireApprovedUser,
    requirePermission(PERMISSIONS.WATER_BALANCE_READ),
    requireZoneAccess('zoneId', deps.resolveZoneParentDistrict),
    (req, res) => {
      res.status(200).json({
        data: {
          zoneId: req.params.zoneId,
          authorized: true,
          note: 'Zone access verified. Water balance endpoints implemented in Stage 7.',
        },
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
    },
  );

  return router;
}

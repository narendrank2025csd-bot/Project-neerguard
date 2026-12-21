import { Router } from 'express';
import { commandCentreQuerySchema } from '../../../shared/command-centre.ts';
import { PERMISSIONS } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { CommandCentreService } from '../../services/command-centre.service.ts';
import {
  checkDistrictAccess,
  type SecurityAuditRecorder,
} from '../../services/permissions.service.ts';

/**
 * Government Command Centre read-only API routes.
 * Strictly guarded by Firebase token verification, APPROVED status,
 * COMMAND_CENTRE_READ permission (GOV_ADMIN only), and district jurisdiction scope.
 */
export function createCommandCentreRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  commandCentreService: CommandCentreService;
  auditRecorder: SecurityAuditRecorder;
}): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.tokenVerifier, deps.auditRecorder);
  const requireApprovedUser = createRequireApprovedUserMiddleware(
    deps.authService,
    deps.auditRecorder,
  );
  const { requirePermission } = createAuthorizeHelpers(deps.auditRecorder);

  router.use(
    authenticate,
    requireApprovedUser,
    requirePermission(PERMISSIONS.COMMAND_CENTRE_READ),
  );

  router.get('/districts', async (req, res, next) => {
    try {
      const districts = await deps.commandCentreService.listDistrictOptions(req.accessScope!);
      res.status(200).json({
        data: districts,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin:
            districts.length === 0
              ? 'SYSTEM'
              : new Set(districts.map((d) => d.dataOrigin)).size === 1
                ? districts[0].dataOrigin
                : 'MIXED',
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/overview', async (req, res, next) => {
    try {
      const parsed = commandCentreQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid Command Centre query parameters.',
            parsed.error.issues,
          ),
        );
        return;
      }

      const scope = req.accessScope!;
      if (parsed.data.districtId && !checkDistrictAccess(scope, parsed.data.districtId)) {
        await deps.auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
          action: 'COMMAND_CENTRE_DISTRICT_DENIED',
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
            'You are not authorised to view analytics for this district.',
          ),
        );
        return;
      }

      const overview = await deps.commandCentreService.getOverview(scope, parsed.data);
      const dataOrigin =
        overview.provenance.dominantOrigin === 'NONE'
          ? 'SYSTEM'
          : overview.provenance.dominantOrigin;

      res.status(200).json({
        data: overview,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

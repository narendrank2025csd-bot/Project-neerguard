import { Router } from 'express';
import {
  registerSessionMetadataSchema,
  updatePreferencesSchema,
  type AuthenticatedUserDto,
} from '../../../shared/auth.ts';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../../services/permissions.service.ts';

export function createAuthRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  auditRecorder: SecurityAuditRecorder;
}): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.tokenVerifier, deps.auditRecorder);
  const requireApprovedUser = createRequireApprovedUserMiddleware(
    deps.authService,
    deps.auditRecorder,
  );

  /**
   * Returns current authenticated user & approval status (including PENDING_APPROVAL,
   * REJECTED, and SUSPENDED states so the frontend can display the right status page).
   */
  router.get('/me', authenticate, async (req, res, next) => {
    try {
      const identity = req.verifiedIdentity!;
      const session = await deps.authService.getSession(identity);
      if (!session) {
        next(
          new AppError(
            404,
            'ACCOUNT_NOT_REGISTERED',
            'No NEERGUARD profile exists for this verified identity yet.',
          ),
        );
        return;
      }

      const payload: ApiSuccessResponse<AuthenticatedUserDto> = {
        data: session,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      };
      res.status(200).json(payload);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Establishes or restores a session after Firebase login/registration.
   * Uses strict Zod validation so client payloads cannot inject role or status.
   */
  router.post('/session', authenticate, async (req, res, next) => {
    try {
      const parsed = registerSessionMetadataSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid session registration metadata.',
            parsed.error.issues,
          ),
        );
        return;
      }

      const session = await deps.authService.establishSession({
        identity: req.verifiedIdentity!,
        fullNameOverride: parsed.data.fullName,
        preferredLocale: parsed.data.preferredLocale,
        requestId: req.requestId ?? null,
      });

      await deps.auditRecorder.record({
        actorUserId: session.id,
        actorRoleSnapshot: session.role ?? 'UNASSIGNED',
        action: 'USER_SESSION_SYNC',
        resourceType: 'auth',
        resourceId: session.id,
        outcome: 'ALLOW',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
        metadataJson: { status: session.status },
      });

      const payload: ApiSuccessResponse<AuthenticatedUserDto> = {
        data: session,
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      };
      res.status(200).json(payload);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Allows approved users to update only their own locale preference.
   */
  router.patch('/preferences', authenticate, requireApprovedUser, async (req, res, next) => {
    try {
      const parsed = updatePreferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid preferences payload.', parsed.error.issues),
        );
        return;
      }

      const { getDb } = await import('../../db/index.ts');
      const { updateUserPreferredLocale } = await import('../../db/repositories/user.repository.ts');
      const updated = await updateUserPreferredLocale(
        getDb(),
        req.currentUser!.id,
        parsed.data.preferredLocale,
      );
      if (!updated) {
        next(new AppError(404, 'USER_NOT_FOUND', 'User profile not found.'));
        return;
      }

      res.status(200).json({
        data: { preferredLocale: updated.preferredLocale },
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', authenticate, async (req, res, next) => {
    try {
      const session = await deps.authService.getSession(req.verifiedIdentity!);
      await deps.auditRecorder.record({
        actorUserId: session?.id ?? null,
        actorRoleSnapshot: session?.role ?? 'UNASSIGNED',
        action: 'USER_LOGOUT',
        resourceType: 'auth',
        resourceId: session?.id ?? null,
        outcome: 'ALLOW',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
      });

      res.status(200).json({
        data: { loggedOut: true },
        meta: {
          requestId: req.requestId ?? 'unknown',
          generatedAt: new Date().toISOString(),
          dataOrigin: 'SYSTEM',
        },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

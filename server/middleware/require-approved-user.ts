import type { NextFunction, Request, Response } from 'express';
import { isAccountOperational } from '../../shared/permissions.ts';
import type { AuthenticationService } from '../services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../services/permissions.service.ts';
import { AppError } from './error-handler.ts';

/**
 * Loads the internal NEERGUARD user record and blocks unknown, pending,
 * rejected, or suspended accounts from accessing protected API endpoints.
 */
export function createRequireApprovedUserMiddleware(
  authService: AuthenticationService,
  auditRecorder: SecurityAuditRecorder,
) {
  return async function requireApprovedUser(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    if (!req.verifiedIdentity) {
      next(new AppError(401, 'AUTH_REQUIRED', 'Authentication token is required.'));
      return;
    }

    try {
      const resolved = await authService.resolveUserAndScope(req.verifiedIdentity);
      if (!resolved) {
        await auditRecorder.record({
          actorUserId: null,
          actorRoleSnapshot: 'UNKNOWN_ACCOUNT',
          action: 'ACCESS_DENIED_UNKNOWN_USER',
          resourceType: 'auth',
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { path: req.path },
        });
        next(
          new AppError(
            403,
            'ACCOUNT_NOT_REGISTERED',
            'No NEERGUARD account is registered for this identity. Complete registration first.',
          ),
        );
        return;
      }

      const { user, scope } = resolved;
      req.currentUser = user;
      req.accessScope = scope;

      if (!isAccountOperational(user.status)) {
        const errorCodeMap = {
          PENDING_APPROVAL: 'ACCOUNT_PENDING_APPROVAL',
          REJECTED: 'ACCOUNT_REJECTED',
          SUSPENDED: 'ACCOUNT_SUSPENDED',
          APPROVED: 'FORBIDDEN',
        } as const;

        const messageMap = {
          PENDING_APPROVAL: 'Your account is awaiting administrator approval.',
          REJECTED: 'Your account request has been rejected.',
          SUSPENDED: 'Your account has been suspended. Contact the system administrator.',
          APPROVED: 'Access denied.',
        } as const;

        await auditRecorder.record({
          actorUserId: user.id,
          actorRoleSnapshot: user.role ?? 'UNASSIGNED',
          action: `ACCESS_DENIED_${user.status}`,
          resourceType: 'auth',
          resourceId: user.id,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { path: req.path },
        });

        next(new AppError(403, errorCodeMap[user.status], messageMap[user.status]));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

import type { NextFunction, Request, Response } from 'express';
import type { Permission } from '../../shared/permissions.ts';
import type { UserRole } from '../../shared/enums.ts';
import {
  checkPermissions,
  type SecurityAuditRecorder,
} from '../services/permissions.service.ts';
import { AppError } from './error-handler.ts';

export function createAuthorizeHelpers(auditRecorder: SecurityAuditRecorder) {
  function requireRole(...allowedRoles: UserRole[]) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      const user = req.currentUser;
      if (!user || user.status !== 'APPROVED' || !user.role || !allowedRoles.includes(user.role)) {
        await auditRecorder.record({
          actorUserId: user?.id ?? null,
          actorRoleSnapshot: user?.role ?? 'UNASSIGNED',
          action: 'ROLE_AUTHORIZATION_DENIED',
          resourceType: 'route',
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { path: req.path, requiredRoles: allowedRoles },
        });
        next(new AppError(403, 'FORBIDDEN', 'You do not have the required role for this action.'));
        return;
      }
      next();
    };
  }

  function requirePermission(...requiredPermissions: Permission[]) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      const user = req.currentUser;
      if (!user || user.status !== 'APPROVED' || !checkPermissions(user.role, requiredPermissions)) {
        await auditRecorder.record({
          actorUserId: user?.id ?? null,
          actorRoleSnapshot: user?.role ?? 'UNASSIGNED',
          action: 'PERMISSION_DENIED',
          resourceType: 'route',
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { path: req.path, requiredPermissions },
        });
        next(
          new AppError(
            403,
            'INSUFFICIENT_PERMISSION',
            'You do not have permission to perform this action.',
          ),
        );
        return;
      }
      next();
    };
  }

  return { requireRole, requirePermission };
}

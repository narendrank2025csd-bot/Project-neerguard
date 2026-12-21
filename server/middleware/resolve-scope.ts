import type { NextFunction, Request, Response } from 'express';
import {
  checkDistrictAccess,
  checkZoneAccess,
  type SecurityAuditRecorder,
} from '../services/permissions.service.ts';
import { AppError } from './error-handler.ts';

/**
 * Jurisdiction isolation middleware preventing IDOR and parameter tampering.
 * Compares requested districtId / zoneId against the authoritative DB-resolved
 * `req.accessScope` attached during authentication.
 */
export function createScopeGuards(auditRecorder: SecurityAuditRecorder) {
  function requireDistrictAccess(paramName = 'districtId') {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      const scope = req.accessScope;
      const districtId = req.params[paramName] ?? (typeof req.query[paramName] === 'string' ? req.query[paramName] : undefined);

      if (!scope || !districtId || !checkDistrictAccess(scope, districtId)) {
        await auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
          action: 'DISTRICT_SCOPE_DENIED',
          resourceType: 'districts',
          resourceId: districtId ?? null,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
        });
        next(
          new AppError(
            403,
            'DISTRICT_ACCESS_DENIED',
            'You are not authorised to access this district.',
          ),
        );
        return;
      }
      next();
    };
  }

  function requireZoneAccess(
    paramName = 'zoneId',
    resolveParentDistrictId?: (zoneId: string) => Promise<string | undefined>,
  ) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      const scope = req.accessScope;
      const zoneId = req.params[paramName] ?? (typeof req.query[paramName] === 'string' ? req.query[paramName] : undefined);

      if (!scope || !zoneId) {
        next(
          new AppError(
            403,
            'ZONE_ACCESS_DENIED',
            'You are not authorised to access this distribution zone.',
          ),
        );
        return;
      }

      const parentDistrictId = resolveParentDistrictId
        ? await resolveParentDistrictId(zoneId)
        : undefined;

      if (!checkZoneAccess(scope, zoneId, parentDistrictId)) {
        await auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
          action: 'ZONE_SCOPE_DENIED',
          resourceType: 'distribution_zones',
          resourceId: zoneId,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
        });
        next(
          new AppError(
            403,
            'ZONE_ACCESS_DENIED',
            'You are not authorised to access this distribution zone.',
          ),
        );
        return;
      }

      next();
    };
  }

  return { requireDistrictAccess, requireZoneAccess };
}

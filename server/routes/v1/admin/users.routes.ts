import { Router } from 'express';
import { z } from 'zod';
import {
  ADMIN_USER_LIST_QUERY_SCHEMA,
  approveUserSchema,
  rejectOrSuspendUserSchema,
  updateUserAccessSchema,
} from '../../../../shared/auth.ts';
import { PERMISSIONS } from '../../../../shared/permissions.ts';
import type { TokenVerifier } from '../../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../../middleware/authorize.ts';
import { AppError } from '../../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../../services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../../../services/permissions.service.ts';
import type { SystemDataModeStatusDto } from '../../../../shared/api.ts';
import type { UserApprovalService } from '../../../services/user-approval.service.ts';

const USER_ID_PARAM_SCHEMA = z.string().uuid();

function parseUserIdParam(rawId: string): string {
  const parsed = USER_ID_PARAM_SCHEMA.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'User ID must be a valid UUID.', parsed.error.issues);
  }
  return parsed.data;
}

export function createAdminUsersRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  approvalService: UserApprovalService;
  auditRecorder: SecurityAuditRecorder;
  getSystemDataMode?: () => SystemDataModeStatusDto;
}): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(deps.tokenVerifier, deps.auditRecorder);
  const requireApprovedUser = createRequireApprovedUserMiddleware(
    deps.authService,
    deps.auditRecorder,
  );
  const { requirePermission } = createAuthorizeHelpers(deps.auditRecorder);

  // Strict baseline guard: authenticated + APPROVED + SYSTEM_ADMIN permissions
  router.use(authenticate, requireApprovedUser);

  router.get(
    '/users',
    requirePermission(PERMISSIONS.USERS_READ),
    async (req, res, next) => {
      try {
        const parsed = ADMIN_USER_LIST_QUERY_SCHEMA.safeParse(req.query);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters.', parsed.error.issues));
          return;
        }
        const { users, total } = await deps.approvalService.listUsers(parsed.data);
        res.status(200).json({
          data: users,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
            pagination: {
              page: parsed.data.page,
              limit: parsed.data.limit,
              total,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/users/:id',
    requirePermission(PERMISSIONS.USERS_READ),
    async (req, res, next) => {
      try {
        const targetUserId = parseUserIdParam(req.params.id);
        const user = await deps.approvalService.getUserById(targetUserId);
        res.status(200).json({
          data: user,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/users/:id/approve',
    requirePermission(PERMISSIONS.USERS_APPROVE),
    async (req, res, next) => {
      try {
        const parsed = approveUserSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid approval payload.', parsed.error.issues));
          return;
        }
        const targetUserId = parseUserIdParam(req.params.id);
        const updated = await deps.approvalService.approveUser({
          actor: req.currentUser!,
          targetUserId,
          role: parsed.data.role,
          departmentId: parsed.data.departmentId,
          districtIds: parsed.data.districtIds,
          zoneIds: parsed.data.zoneIds,
          reason: parsed.data.reason,
          requestId: req.requestId ?? null,
        });
        res.status(200).json({
          data: updated,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/users/:id/reject',
    requirePermission(PERMISSIONS.USERS_APPROVE),
    async (req, res, next) => {
      try {
        const parsed = rejectOrSuspendUserSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Rejection reason is required.', parsed.error.issues));
          return;
        }
        const targetUserId = parseUserIdParam(req.params.id);
        const updated = await deps.approvalService.rejectUser({
          actor: req.currentUser!,
          targetUserId,
          reason: parsed.data.reason,
          requestId: req.requestId ?? null,
        });
        res.status(200).json({
          data: updated,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/users/:id/suspend',
    requirePermission(PERMISSIONS.USERS_MANAGE_ACCESS),
    async (req, res, next) => {
      try {
        const parsed = rejectOrSuspendUserSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Suspension reason is required.', parsed.error.issues));
          return;
        }
        const targetUserId = parseUserIdParam(req.params.id);
        const updated = await deps.approvalService.suspendUser({
          actor: req.currentUser!,
          targetUserId,
          reason: parsed.data.reason,
          requestId: req.requestId ?? null,
        });
        res.status(200).json({
          data: updated,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/users/:id/access',
    requirePermission(PERMISSIONS.USERS_MANAGE_ACCESS),
    async (req, res, next) => {
      try {
        const parsed = updateUserAccessSchema.safeParse(req.body);
        if (!parsed.success) {
          next(new AppError(400, 'VALIDATION_ERROR', 'Invalid access update payload.', parsed.error.issues));
          return;
        }
        const targetUserId = parseUserIdParam(req.params.id);
        const updated = await deps.approvalService.updateAccess({
          actor: req.currentUser!,
          targetUserId,
          role: parsed.data.role,
          status: parsed.data.status,
          departmentId: parsed.data.departmentId,
          districtIds: parsed.data.districtIds,
          zoneIds: parsed.data.zoneIds,
          reason: parsed.data.reason,
          requestId: req.requestId ?? null,
        });
        res.status(200).json({
          data: updated,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/departments',
    requirePermission(PERMISSIONS.DEPARTMENTS_MANAGE),
    async (req, res, next) => {
      try {
        const { getDb } = await import('../../../db/index.ts');
        const { listActiveDepartments } = await import(
          '../../../db/repositories/department.repository.ts'
        );
        const rows = await listActiveDepartments(getDb());
        res.status(200).json({
          data: rows,
          meta: {
            requestId: req.requestId ?? 'unknown',
            generatedAt: new Date().toISOString(),
            dataOrigin: 'SYSTEM',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/system/data-mode',
    requirePermission(PERMISSIONS.SETTINGS_MANAGE),
    (req, res, next) => {
      if (!deps.getSystemDataMode) {
        next(
          new AppError(
            501,
            'DATA_MODE_UNAVAILABLE',
            'System data mode diagnostics are not configured for this router instance.',
          ),
        );
        return;
      }

      res.status(200).json({
        data: deps.getSystemDataMode(),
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

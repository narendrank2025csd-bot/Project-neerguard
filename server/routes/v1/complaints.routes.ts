import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  assignComplaintSchema,
  complaintOpsFilterQuerySchema,
  recordCorrectiveActionSchema,
  recordInvestigationSchema,
  transitionComplaintSchema,
  verifyCorrectiveActionSchema,
  type ComplaintStatus,
} from '../../../shared/citizen-portal.ts';
import { PERMISSIONS, hasPermission } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { CitizenPortalService } from '../../services/citizen-portal.service.ts';
import type { SecurityAuditRecorder } from '../../services/permissions.service.ts';

function isRoleAllowedForTransition(
  role: NonNullable<Request['currentUser']>['role'],
  targetStatus: ComplaintStatus,
): boolean {
  switch (targetStatus) {
    case 'UNDER_REVIEW':
    case 'ACCEPTED':
    case 'REJECTED':
      return (
        hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN) ||
        hasPermission(role, PERMISSIONS.INSPECTIONS_CLOSE)
      );
    case 'ASSIGNED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN);
    case 'INVESTIGATION_IN_PROGRESS':
    case 'ACTION_REQUIRED':
      return (
        hasPermission(role, PERMISSIONS.INSPECTIONS_EXECUTE) ||
        hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN)
      );
    case 'RESOLVED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_VERIFY);
    case 'CLOSED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_CLOSE);
    default:
      return false;
  }
}

/**
 * Stage 11 Authenticated Complaint Operations API (`/api/v1/complaints`).
 * Strictly isolated from `/api/v1/public` — unauthenticated callers receive 401,
 * SYSTEM_ADMIN receives 403, and operational roles are enforced server-side
 * with district jurisdiction scoping and immutable security audit events.
 */
export function createComplaintsOpsRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  citizenPortalService: CitizenPortalService;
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

  const makeMeta = (req: Request) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin:
      deps.citizenPortalService.getPersistenceMode() === 'POSTGRES'
        ? ('MANUAL_ENTRY' as const)
        : ('SYNTHETIC_DEMO' as const),
  });

  const requireAnyPermission =
    (...perms: Array<(typeof PERMISSIONS)[keyof typeof PERMISSIONS]>) =>
    async (req: Request, _res: Response, next: NextFunction) => {
      const role = req.currentUser?.role ?? null;
      const allowed = perms.some((p) => hasPermission(role, p));
      if (!allowed) {
        await deps.auditRecorder.record({
          actorUserId: req.currentUser?.id ?? null,
          actorRoleSnapshot: role ?? 'UNASSIGNED',
          action: 'COMPLAINT_PERMISSION_DENIED',
          resourceType: 'complaints',
          resourceId: typeof req.params.reference === 'string' ? req.params.reference : null,
          outcome: 'DENY',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          metadataJson: { requiredAny: perms },
        });
        next(
          new AppError(
            403,
            'INSUFFICIENT_PERMISSION',
            'You do not have permission to perform this complaint action.',
          ),
        );
        return;
      }
      next();
    };

  const getActor = (req: Request) => ({
    userId: req.currentUser!.id,
    role: req.currentUser!.role!,
    fullName: req.currentUser!.fullName,
  });

  const recordOutcome = async (
    req: Request,
    action: string,
    reference: string,
    outcome: 'ALLOW' | 'DENY',
    metadataJson?: Record<string, unknown>,
  ) => {
    await deps.auditRecorder.record({
      actorUserId: req.currentUser?.id ?? null,
      actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
      action,
      resourceType: 'complaints',
      resourceId: reference,
      outcome,
      requestId: req.requestId ?? null,
      ipAddress: req.ip ?? null,
      metadataJson,
    });
  };

  router.get(
    '/departments',
    requirePermission(PERMISSIONS.INSPECTIONS_READ),
    (req, res) => {
      res.status(200).json({
        data: deps.citizenPortalService.getDepartments(),
        meta: makeMeta(req),
      });
    },
  );

  router.get(
    '/',
    requirePermission(PERMISSIONS.INSPECTIONS_READ),
    async (req, res, next) => {
      const parsed = complaintOpsFilterQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid complaint filter query parameters.',
            parsed.error.issues,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.listComplaintsForOps(
          req.accessScope!,
          parsed.data,
        );
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:reference',
    requirePermission(PERMISSIONS.INSPECTIONS_READ),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      try {
        const data = await deps.citizenPortalService.getComplaintForOps(req.accessScope!, reference);
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.statusCode === 403) {
          await recordOutcome(req, 'COMPLAINT_ACCESS_DENIED', reference, 'DENY');
        }
        next(err);
      }
    },
  );

  router.get(
    '/:reference/audit',
    requirePermission(PERMISSIONS.INSPECTIONS_READ),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      try {
        const data = await deps.citizenPortalService.getAuditTrailForOps(req.accessScope!, reference);
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.statusCode === 403) {
          await recordOutcome(req, 'COMPLAINT_AUDIT_DENIED', reference, 'DENY');
        }
        next(err);
      }
    },
  );

  router.post(
    '/:reference/transition',
    requirePermission(PERMISSIONS.INSPECTIONS_READ),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      const parsed = transitionComplaintSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid complaint status transition payload.',
            parsed.error.issues,
          ),
        );
        return;
      }

      const role = req.currentUser?.role ?? null;
      if (!isRoleAllowedForTransition(role, parsed.data.targetStatus)) {
        await recordOutcome(req, 'COMPLAINT_TRANSITION_DENIED', reference, 'DENY', {
          targetStatus: parsed.data.targetStatus,
        });
        next(
          new AppError(
            403,
            'INSUFFICIENT_PERMISSION',
            `Your role cannot transition complaints to ${parsed.data.targetStatus}.`,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.transitionComplaint(
          req.accessScope!,
          reference,
          getActor(req),
          parsed.data,
        );
        await recordOutcome(req, `COMPLAINT_STATUS_${parsed.data.targetStatus}`, reference, 'ALLOW', {
          targetStatus: parsed.data.targetStatus,
          rowVersion: data.rowVersion,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reference/assign',
    requirePermission(PERMISSIONS.INSPECTIONS_ASSIGN),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      const parsed = assignComplaintSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid complaint assignment payload.',
            parsed.error.issues,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.assignComplaint(
          req.accessScope!,
          reference,
          getActor(req),
          parsed.data,
        );
        await recordOutcome(req, 'COMPLAINT_ASSIGNED', reference, 'ALLOW', {
          departmentCode: parsed.data.departmentCode,
          priority: parsed.data.priority,
          rowVersion: data.rowVersion,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reference/investigations',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_EXECUTE, PERMISSIONS.INSPECTIONS_ASSIGN),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      const parsed = recordInvestigationSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid field investigation payload.',
            parsed.error.issues,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.recordInvestigation(
          req.accessScope!,
          reference,
          getActor(req),
          parsed.data,
        );
        await recordOutcome(req, 'COMPLAINT_INVESTIGATION_RECORDED', reference, 'ALLOW', {
          problemVerified: parsed.data.problemVerified,
          infrastructureCondition: parsed.data.infrastructureCondition,
          rowVersion: data.rowVersion,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reference/corrective-actions',
    requireAnyPermission(PERMISSIONS.INSPECTIONS_EXECUTE, PERMISSIONS.INSPECTIONS_ASSIGN),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      const parsed = recordCorrectiveActionSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid corrective action payload.',
            parsed.error.issues,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.recordCorrectiveAction(
          req.accessScope!,
          reference,
          getActor(req),
          parsed.data,
        );
        await recordOutcome(req, 'COMPLAINT_CORRECTIVE_ACTION_RECORDED', reference, 'ALLOW', {
          workStatus: parsed.data.workStatus,
          rowVersion: data.rowVersion,
        });
        res.status(201).json({ data, meta: makeMeta(req) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reference/corrective-actions/:actionId/verify',
    requirePermission(PERMISSIONS.INSPECTIONS_VERIFY),
    async (req, res, next) => {
      const reference = String(req.params.reference ?? '').trim();
      const actionId = String(req.params.actionId ?? '').trim();
      const parsed = verifyCorrectiveActionSchema.safeParse(req.body);
      if (!parsed.success) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid verification payload.',
            parsed.error.issues,
          ),
        );
        return;
      }

      try {
        const data = await deps.citizenPortalService.verifyCorrectiveAction(
          req.accessScope!,
          reference,
          actionId,
          getActor(req),
          parsed.data,
        );
        await recordOutcome(req, 'COMPLAINT_CORRECTIVE_ACTION_VERIFIED', reference, 'ALLOW', {
          actionId,
          outcome: parsed.data.outcome,
          rowVersion: data.rowVersion,
        });
        res.status(200).json({ data, meta: makeMeta(req) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'SELF_VERIFICATION_FORBIDDEN') {
          await recordOutcome(req, 'COMPLAINT_SELF_VERIFICATION_DENIED', reference, 'DENY', {
            actionId,
          });
        }
        next(err);
      }
    },
  );

  return router;
}

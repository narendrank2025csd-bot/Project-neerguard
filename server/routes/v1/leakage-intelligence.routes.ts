import { Router } from 'express';
import { z } from 'zod';
import {
  escalateCaseRequestSchema,
  ingestSignalsRequestSchema,
  leakageFilterQuerySchema,
  overturnConfirmationRequestSchema,
  reaffirmConfirmationRequestSchema,
  recomputePriorityRequestSchema,
  reconcileConflictsRequestSchema,
  triageCaseRequestSchema,
  updateAssessmentsRequestSchema,
} from '../../../shared/leakage-intelligence.ts';
import { PERMISSIONS } from '../../../shared/permissions.ts';
import type { TokenVerifier } from '../../auth/token-verification.ts';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.ts';
import { createAuthorizeHelpers } from '../../middleware/authorize.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { createRequireApprovedUserMiddleware } from '../../middleware/require-approved-user.ts';
import type { AuthenticationService } from '../../services/authentication.service.ts';
import type { LeakageIntelligenceService } from '../../services/leakage-intelligence.service.ts';
import {
  checkDistrictAccess,
  type SecurityAuditRecorder,
} from '../../services/permissions.service.ts';

const uuidParamSchema = z.string().uuid('Invalid leakage case identifier');

/**
 * Stage 8 Leakage Intelligence API routes (`/api/v1/leakage`).
 * RBAC:
 *   - GET endpoints: LEAKAGE_READ (GOV_ADMIN read-only, ENGINEER scoped)
 *   - POST/PUT write endpoints: LEAKAGE_TRIAGE (ENGINEER scoped only)
 *   - POST /cases/:id/escalate: LEAKAGE_TRIAGE + INSPECTIONS_ASSIGN
 *   - FIELD_OFFICER and SYSTEM_ADMIN receive 403 Forbidden.
 */
export function createLeakageIntelligenceRouter(deps: {
  tokenVerifier: TokenVerifier;
  authService: AuthenticationService;
  leakageService: LeakageIntelligenceService;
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

  const makeMeta = (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    dataOrigin: string = 'SYSTEM',
  ) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin: dataOrigin === 'NONE' ? 'SYSTEM' : dataOrigin,
  });

  const parseQuery = async (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    next: Parameters<Parameters<typeof router.get>[1]>[2],
  ) => {
    const parsed = leakageFilterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid Leakage Intelligence query parameters.',
          parsed.error.issues,
        ),
      );
      return null;
    }
    if (parsed.data.districtId && !checkDistrictAccess(req.accessScope!, parsed.data.districtId)) {
      await deps.auditRecorder.record({
        actorUserId: req.currentUser?.id ?? null,
        actorRoleSnapshot: req.currentUser?.role ?? 'UNASSIGNED',
        action: 'LEAKAGE_ACCESS_DENIED',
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
          'You are not authorised to view leakage intelligence for this district.',
        ),
      );
      return null;
    }
    return parsed.data;
  };

  const parseCaseId = (
    idParam: string,
    next: Parameters<Parameters<typeof router.get>[1]>[2],
  ): string | null => {
    const parsed = uuidParamSchema.safeParse(idParam);
    if (!parsed.success) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid leakage case identifier.'));
      return null;
    }
    return parsed.data;
  };

  // --- READ ENDPOINTS (GOV_ADMIN read-only + ENGINEER scoped) ---

  router.get('/overview', requirePermission(PERMISSIONS.LEAKAGE_READ), async (req, res, next) => {
    try {
      const query = await parseQuery(req, next);
      if (!query) return;
      const data = await deps.leakageService.getOverview(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/cases', requirePermission(PERMISSIONS.LEAKAGE_READ), async (req, res, next) => {
    try {
      const query = await parseQuery(req, next);
      if (!query) return;
      const data = await deps.leakageService.getCases(req.accessScope!, query);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/cases/:id', requirePermission(PERMISSIONS.LEAKAGE_READ), async (req, res, next) => {
    try {
      const caseId = parseCaseId(String(req.params.id), next);
      if (!caseId) return;
      const role = req.currentUser?.role === 'ENGINEER' ? 'ENGINEER' : 'GOV_ADMIN';
      const data = await deps.leakageService.getCaseDossier(req.accessScope!, caseId, role);
      res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
    } catch (error) {
      next(error);
    }
  });

  // --- WRITE ENDPOINTS (ENGINEER scoped only) ---

  router.post(
    '/ingest-signals',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const parsed = ingestSignalsRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid signal ingestion payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.ingestSignals({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: req.currentUser!.role ?? 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, 'SYSTEM') });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/cases/:id/triage',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const caseId = parseCaseId(String(req.params.id), next);
        if (!caseId) return;
        const parsed = triageCaseRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid triage request body.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.triageCase({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          anomalyId: caseId,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.put(
    '/cases/:id/assessments',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const caseId = parseCaseId(String(req.params.id), next);
        if (!caseId) return;
        const parsed = updateAssessmentsRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid competing cause assessment payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.updateAssessments({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          anomalyId: caseId,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/cases/:id/escalate',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    requirePermission(PERMISSIONS.INSPECTIONS_ASSIGN),
    async (req, res, next) => {
      try {
        const caseId = parseCaseId(String(req.params.id), next);
        if (!caseId) return;
        const parsed = escalateCaseRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid escalation payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.escalateCase({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          anomalyId: caseId,
          input: parsed.data,
        });
        res.status(201).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/cases/:id/reaffirm-confirmation',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const caseId = parseCaseId(String(req.params.id), next);
        if (!caseId) return;
        const parsed = reaffirmConfirmationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid reaffirmation payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.reaffirmConfirmation({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          anomalyId: caseId,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/cases/:id/overturn-confirmation',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const caseId = parseCaseId(String(req.params.id), next);
        if (!caseId) return;
        const parsed = overturnConfirmationRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid overturn payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.overturnConfirmation({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          anomalyId: caseId,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, data.provenance.dataOrigin) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/recompute-priority',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const parsed = recomputePriorityRequestSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid priority recomputation payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.recomputePriority({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, 'SYSTEM') });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/reconcile-conflicts',
    requirePermission(PERMISSIONS.LEAKAGE_TRIAGE),
    async (req, res, next) => {
      try {
        const parsed = reconcileConflictsRequestSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Invalid conflict reconciliation payload.',
              parsed.error.issues,
            ),
          );
          return;
        }
        const data = await deps.leakageService.reconcileConflicts({
          scope: req.accessScope!,
          actorUserId: req.currentUser!.id,
          actorRoleSnapshot: 'ENGINEER',
          requestId: req.requestId ?? null,
          ipAddress: req.ip ?? null,
          input: parsed.data,
        });
        res.status(200).json({ data, meta: makeMeta(req, 'SYSTEM') });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

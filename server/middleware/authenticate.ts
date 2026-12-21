import type { NextFunction, Request, Response } from 'express';
import type { AccessScope } from '../../shared/permissions.ts';
import type { VerifiedIdentity, TokenVerifier } from '../auth/token-verification.ts';
import { extractBearerToken } from '../auth/token-verification.ts';
import type { ProvisionedUserRecord } from '../auth/user-provisioning.ts';
import type { SecurityAuditRecorder } from '../services/permissions.service.ts';
import { AppError } from './error-handler.ts';

declare global {
  namespace Express {
    interface Request {
      verifiedIdentity?: VerifiedIdentity;
      currentUser?: ProvisionedUserRecord;
      accessScope?: AccessScope;
    }
  }
}

export function createAuthenticateMiddleware(
  verifier: TokenVerifier,
  auditRecorder: SecurityAuditRecorder,
) {
  return async function authenticate(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      await auditRecorder.record({
        actorUserId: null,
        actorRoleSnapshot: 'UNAUTHENTICATED',
        action: 'AUTH_MISSING_TOKEN',
        resourceType: 'auth',
        outcome: 'DENY',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
        metadataJson: { path: req.path },
      });
      next(new AppError(401, 'AUTH_REQUIRED', 'Authentication token is required.'));
      return;
    }

    try {
      // Never log raw token strings anywhere
      req.verifiedIdentity = await verifier.verifyIdToken(token);
      next();
    } catch (error) {
      const code = error instanceof AppError ? error.code : 'TOKEN_INVALID';
      await auditRecorder.record({
        actorUserId: null,
        actorRoleSnapshot: 'UNAUTHENTICATED',
        action: `AUTH_FAILED_${code}`,
        resourceType: 'auth',
        outcome: 'DENY',
        requestId: req.requestId ?? null,
        ipAddress: req.ip ?? null,
        metadataJson: { path: req.path },
      });
      next(error);
    }
  };
}

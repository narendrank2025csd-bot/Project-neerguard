import type { AppEnv } from '../config/env.ts';
import { AppError } from '../middleware/error-handler.ts';
import { getFirebaseAdminAuth } from './firebase-admin.ts';

export interface VerifiedIdentity {
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  authTimeSeconds: number;
  issuedAtSeconds: number;
}

export interface TokenVerifier {
  verifyIdToken(idToken: string): Promise<VerifiedIdentity>;
}

/**
 * Extracts a Firebase ID token strictly from the Authorization Bearer header.
 * Never accepts tokens from query strings or request bodies.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

function mapFirebaseAuthError(error: unknown): AppError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/id-token-expired') {
    return new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired.');
  }
  if (code === 'auth/id-token-revoked') {
    return new AppError(401, 'TOKEN_REVOKED', 'Authentication token has been revoked.');
  }
  return new AppError(401, 'TOKEN_INVALID', 'Authentication token is invalid.');
}

/**
 * Determines whether Firebase Admin ID token revocation checks can be performed
 * with the current server credentials (service account JSON or Cloud Run ADC).
 */
export function shouldCheckTokenRevocation(source: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    source.GOOGLE_APPLICATION_CREDENTIALS?.trim() || source.K_SERVICE?.trim(),
  );
}

/**
 * Production Firebase ID token verifier using Firebase Admin SDK.
 * Enables revocation checking (`checkRevoked = true`) when credentials permit.
 */
export function createFirebaseTokenVerifier(env: AppEnv): TokenVerifier {
  return {
    async verifyIdToken(idToken: string): Promise<VerifiedIdentity> {
      const auth = getFirebaseAdminAuth(env);
      if (!auth) {
        throw new AppError(
          503,
          'AUTH_NOT_CONFIGURED',
          'Firebase Authentication is not configured on this server.',
        );
      }

      try {
        const decoded = await auth.verifyIdToken(idToken, shouldCheckTokenRevocation());
        if (!decoded.uid || !decoded.email) {
          throw new AppError(
            401,
            'TOKEN_INVALID',
            'Verified token is missing required identity claims.',
          );
        }

        return {
          firebaseUid: decoded.uid,
          email: decoded.email.trim().toLowerCase(),
          emailVerified: Boolean(decoded.email_verified),
          fullName:
            typeof decoded.name === 'string' && decoded.name.trim().length > 0
              ? decoded.name.trim()
              : decoded.email,
          authTimeSeconds: decoded.auth_time,
          issuedAtSeconds: decoded.iat,
        };
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        throw mapFirebaseAuthError(error);
      }
    },
  };
}

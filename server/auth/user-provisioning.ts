import type { SupportedLocale } from '../../shared/enums.ts';
import type { VerifiedIdentity } from './token-verification.ts';
import { withTransaction } from '../db/index.ts';
import {
  findUserByFirebaseUid,
  getUserScopeAssignments,
  syncVerifiedUser,
} from '../db/repositories/user.repository.ts';

export interface ProvisionedUserRecord {
  id: string;
  firebaseUid: string;
  email: string;
  fullName: string;
  role: 'GOV_ADMIN' | 'ENGINEER' | 'FIELD_OFFICER' | 'SYSTEM_ADMIN' | null;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  departmentId: string | null;
  preferredLocale: SupportedLocale;
  approvedAt: Date | null;
  lastLoginAt: Date | null;
}

export interface UserProvisioner {
  findByFirebaseUid(firebaseUid: string): Promise<ProvisionedUserRecord | null>;
  syncOnSession(params: {
    identity: VerifiedIdentity;
    fullNameOverride?: string;
    preferredLocale?: SupportedLocale;
    requestId?: string | null;
  }): Promise<ProvisionedUserRecord>;
  getScopes(userId: string): Promise<{ districtIds: string[]; zoneIds: string[] }>;
}

/**
 * PostgreSQL-backed user provisioner reusing Stage 3 user repository logic.
 * Never duplicates bootstrap-admin rules or trusts client role payloads.
 */
export function createDatabaseUserProvisioner(
  bootstrapAllowlistEnv: string | undefined,
): UserProvisioner {
  return {
    async findByFirebaseUid(firebaseUid: string) {
      const { getDb } = await import('../db/index.ts');
      return findUserByFirebaseUid(getDb(), firebaseUid);
    },
    async syncOnSession({ identity, fullNameOverride, preferredLocale, requestId }) {
      return withTransaction(
        (tx) =>
          syncVerifiedUser(tx, {
            firebaseUid: identity.firebaseUid,
            email: identity.email,
            emailVerified: identity.emailVerified,
            fullName: fullNameOverride?.trim() || identity.fullName,
            preferredLocale,
            bootstrapAllowlistEnv,
            requestId: requestId ?? null,
          }),
        'user session sync',
      );
    },
    async getScopes(userId: string) {
      const { getDb } = await import('../db/index.ts');
      return getUserScopeAssignments(getDb(), userId);
    },
  };
}

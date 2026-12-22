import type { AuthenticatedUserDto } from '../../shared/auth.ts';
import type { SupportedLocale } from '../../shared/enums.ts';
import { getPermissionsForRole, type AccessScope } from '../../shared/permissions.ts';
import type { VerifiedIdentity } from '../auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../auth/user-provisioning.ts';

function normalizeScopeIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function buildAccessScope(
  user: ProvisionedUserRecord,
  assignments: { districtIds: string[]; zoneIds: string[] },
): AccessScope {
  const districtIds = normalizeScopeIds(assignments.districtIds);
  const zoneIds = normalizeScopeIds(assignments.zoneIds);

  // Explicit statewide oversight is granted only to approved GOV_ADMIN accounts
  // that have no narrowing district/zone restriction.
  const hasStatewideRead =
    user.status === 'APPROVED' &&
    user.role === 'GOV_ADMIN' &&
    districtIds.length === 0 &&
    zoneIds.length === 0;

  return {
    districtIds,
    zoneIds,
    hasStatewideRead,
  };
}

export function toAuthenticatedUserDto(
  user: ProvisionedUserRecord,
  scope: AccessScope,
): AuthenticatedUserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    departmentId: user.departmentId,
    preferredLocale: user.preferredLocale,
    permissions: user.status === 'APPROVED' ? getPermissionsForRole(user.role) : [],
    scope:
      user.status === 'APPROVED'
        ? scope
        : { districtIds: [], zoneIds: [], hasStatewideRead: false },
    approvedAt: user.approvedAt ? user.approvedAt.toISOString() : null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

export interface AuthenticationService {
  getSession(identity: VerifiedIdentity): Promise<AuthenticatedUserDto | null>;
  establishSession(params: {
    identity: VerifiedIdentity;
    fullNameOverride?: string;
    preferredLocale?: SupportedLocale;
    requestId?: string | null;
  }): Promise<AuthenticatedUserDto>;
  resolveUserAndScope(identity: VerifiedIdentity): Promise<{
    user: ProvisionedUserRecord;
    scope: AccessScope;
  } | null>;
}

export function createAuthenticationService(
  provisioner: UserProvisioner,
): AuthenticationService {
  return {
    async resolveUserAndScope(identity) {
      const user = await provisioner.findByFirebaseUid(identity.firebaseUid);
      if (!user) {
        return null;
      }
      const assignments = await provisioner.getScopes(user.id);
      return { user, scope: buildAccessScope(user, assignments) };
    },

    async getSession(identity) {
      const resolved = await this.resolveUserAndScope(identity);
      if (!resolved) {
        return null;
      }
      return toAuthenticatedUserDto(resolved.user, resolved.scope);
    },

    async establishSession({ identity, fullNameOverride, preferredLocale, requestId }) {
      const user = await provisioner.syncOnSession({
        identity,
        fullNameOverride,
        preferredLocale,
        requestId,
      });
      const assignments = await provisioner.getScopes(user.id);
      return toAuthenticatedUserDto(user, buildAccessScope(user, assignments));
    },
  };
}

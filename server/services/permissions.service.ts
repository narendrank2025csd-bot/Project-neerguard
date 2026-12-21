import {
  canAccessDistrict,
  canAccessZone,
  hasAllPermissions,
  type AccessScope,
  type Permission,
} from '../../shared/permissions.ts';
import type { UserRole } from '../../shared/enums.ts';

export interface SecurityAuditRecorder {
  record(entry: {
    actorUserId: string | null;
    actorRoleSnapshot: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    outcome: 'ALLOW' | 'DENY' | 'ERROR';
    requestId?: string | null;
    ipAddress?: string | null;
    metadataJson?: Record<string, unknown>;
  }): Promise<void>;
}

/**
 * Safe non-blocking fallback audit writer for environments where PostgreSQL is not yet configured.
 * Logs strictly structured non-secret metadata to stderr so security events remain observable.
 */
export const consoleFallbackAuditRecorder: SecurityAuditRecorder = {
  async record(entry) {
    console.info(
      JSON.stringify({
        channel: 'security_audit_fallback',
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        outcome: entry.outcome,
        actorRoleSnapshot: entry.actorRoleSnapshot,
        requestId: entry.requestId ?? null,
      }),
    );
  },
};

export function createDatabaseAuditRecorder(): SecurityAuditRecorder {
  return {
    async record(entry) {
      const { getDb } = await import('../db/index.ts');
      const { appendAuditLog } = await import('../db/repositories/audit.repository.ts');
      await appendAuditLog(getDb(), entry);
    },
  };
}

export function checkPermissions(
  role: UserRole | null,
  required: readonly Permission[],
): boolean {
  return hasAllPermissions(role, required);
}

export function checkDistrictAccess(scope: AccessScope, districtId: string): boolean {
  return canAccessDistrict(scope, districtId);
}

export function checkZoneAccess(
  scope: AccessScope,
  zoneId: string,
  parentDistrictId?: string,
): boolean {
  return canAccessZone(scope, zoneId, parentDistrictId);
}

import type { AccountStatus, UserRole } from './enums.ts';

/**
 * Granular capability constants separating System Administration
 * from operational Government / Engineering / Field permissions.
 */
export const PERMISSIONS = {
  // Government operational oversight
  COMMAND_CENTRE_READ: 'command_centre:read',
  DISTRICTS_COMPARE: 'districts:compare',
  WATER_BALANCE_READ: 'water_balance:read',
  WATER_BALANCE_WRITE: 'water_balance:write',
  LEAKAGE_READ: 'leakage:read',
  LEAKAGE_TRIAGE: 'leakage:triage',
  PREDICTIVE_READ: 'predictive:read',
  GIS_READ: 'gis:read',
  // Maintenance & field execution
  INSPECTIONS_READ: 'inspections:read',
  INSPECTIONS_ASSIGN: 'inspections:assign',
  INSPECTIONS_EXECUTE: 'inspections:execute',
  INSPECTIONS_VERIFY: 'inspections:verify',
  INSPECTIONS_CLOSE: 'inspections:close',
  MEDIA_UPLOAD: 'media:upload',
  // Read-only AI & reporting
  AI_QUERY: 'ai:query',
  REPORTS_CONSOLIDATED: 'reports:consolidated',
  REPORTS_ZONE: 'reports:zone',
  REPORTS_AUDIT_EXPORT: 'reports:audit_export',
  // System administration (strictly separated from operational writes)
  USERS_READ: 'users:read',
  USERS_APPROVE: 'users:approve',
  USERS_MANAGE_ACCESS: 'users:manage_access',
  DEPARTMENTS_MANAGE: 'departments:manage',
  SETTINGS_MANAGE: 'settings:manage',
  AUDIT_LOGS_READ: 'audit_logs:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Authoritative role-to-permission matrix.
 * SYSTEM_ADMIN does NOT automatically inherit operational water-management access.
 * GOV_ADMIN does NOT inherit user-management or system-configuration privileges.
 */
export const ROLE_PERMISSION_MATRIX: Readonly<Record<UserRole, readonly Permission[]>> = {
  GOV_ADMIN: [
    PERMISSIONS.COMMAND_CENTRE_READ,
    PERMISSIONS.DISTRICTS_COMPARE,
    PERMISSIONS.WATER_BALANCE_READ,
    PERMISSIONS.LEAKAGE_READ,
    PERMISSIONS.PREDICTIVE_READ,
    PERMISSIONS.GIS_READ,
    PERMISSIONS.INSPECTIONS_READ,
    PERMISSIONS.INSPECTIONS_CLOSE,
    PERMISSIONS.AI_QUERY,
    PERMISSIONS.REPORTS_CONSOLIDATED,
  ],
  ENGINEER: [
    PERMISSIONS.WATER_BALANCE_READ,
    PERMISSIONS.WATER_BALANCE_WRITE,
    PERMISSIONS.LEAKAGE_READ,
    PERMISSIONS.LEAKAGE_TRIAGE,
    PERMISSIONS.PREDICTIVE_READ,
    PERMISSIONS.GIS_READ,
    PERMISSIONS.INSPECTIONS_READ,
    PERMISSIONS.INSPECTIONS_ASSIGN,
    PERMISSIONS.INSPECTIONS_VERIFY,
    PERMISSIONS.INSPECTIONS_CLOSE,
    PERMISSIONS.AI_QUERY,
    PERMISSIONS.REPORTS_ZONE,
  ],
  FIELD_OFFICER: [
    PERMISSIONS.INSPECTIONS_READ,
    PERMISSIONS.INSPECTIONS_EXECUTE,
    PERMISSIONS.MEDIA_UPLOAD,
    PERMISSIONS.AI_QUERY,
  ],
  SYSTEM_ADMIN: [
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_APPROVE,
    PERMISSIONS.USERS_MANAGE_ACCESS,
    PERMISSIONS.DEPARTMENTS_MANAGE,
    PERMISSIONS.SETTINGS_MANAGE,
    PERMISSIONS.AUDIT_LOGS_READ,
    PERMISSIONS.REPORTS_AUDIT_EXPORT,
  ],
};

export interface AccessScope {
  districtIds: readonly string[];
  zoneIds: readonly string[];
  // Explicit opt-in flag for statewide oversight (never inferred blindly from role)
  hasStatewideRead: boolean;
}

export function isAccountOperational(status: AccountStatus): boolean {
  return status === 'APPROVED';
}

export function getPermissionsForRole(role: UserRole | null): readonly Permission[] {
  if (!role) {
    return [];
  }
  return ROLE_PERMISSION_MATRIX[role];
}

export function hasPermission(role: UserRole | null, permission: Permission): boolean {
  return getPermissionsForRole(role).includes(permission);
}

export function hasAllPermissions(
  role: UserRole | null,
  required: readonly Permission[],
): boolean {
  const granted = getPermissionsForRole(role);
  return required.every((permission) => granted.includes(permission));
}

export function canAccessDistrict(scope: AccessScope, districtId: string): boolean {
  return scope.hasStatewideRead || scope.districtIds.includes(districtId);
}

export function canAccessZone(scope: AccessScope, zoneId: string, parentDistrictId?: string): boolean {
  if (scope.hasStatewideRead) {
    return true;
  }
  if (scope.zoneIds.includes(zoneId)) {
    return true;
  }
  if (parentDistrictId && scope.districtIds.includes(parentDistrictId)) {
    return true;
  }
  return false;
}

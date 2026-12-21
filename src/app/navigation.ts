import type { UserRole } from '../../shared/enums.ts';
import { PERMISSIONS, hasPermission } from '../../shared/permissions.ts';
import {
  OPERATIONAL_ROUTES,
  type NavGroupId,
  type OperationalRouteDefinition,
  type OperationalRouteId,
} from './route-config.ts';

export interface NavGroupConfig {
  id: NavGroupId;
  items: readonly OperationalRouteDefinition[];
}

const NAV_GROUP_ORDER: readonly NavGroupId[] = [
  'oversight',
  'analytics',
  'operations',
  'reporting',
  'administration',
];

/**
 * Computes the sidebar navigation groups visible to the given role.
 * Never redefines permissions; delegates strictly to shared/permissions.ts.
 * Note: For `reports`, engineers with REPORTS_ZONE also access Reporting via zone scope.
 */
export function getPermittedRoutesForRole(
  role: UserRole | null,
): readonly OperationalRouteDefinition[] {
  if (!role) {
    return [];
  }

  return OPERATIONAL_ROUTES.filter((route) => {
    if (route.id === 'reports') {
      return (
        hasPermission(role, PERMISSIONS.REPORTS_CONSOLIDATED) ||
        hasPermission(role, PERMISSIONS.REPORTS_ZONE)
      );
    }
    return hasPermission(role, route.requiredPermission);
  });
}

export function getVisibleNavGroups(role: UserRole | null): readonly NavGroupConfig[] {
  const permitted = getPermittedRoutesForRole(role);
  return NAV_GROUP_ORDER.map((groupId) => ({
    id: groupId,
    items: permitted.filter((route) => route.group === groupId),
  })).filter((group) => group.items.length > 0);
}

export function getDefaultRouteForRole(role: UserRole | null): OperationalRouteId | null {
  const permitted = getPermittedRoutesForRole(role);
  return permitted.length > 0 ? permitted[0].id : null;
}

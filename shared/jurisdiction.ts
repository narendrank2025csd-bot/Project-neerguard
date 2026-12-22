import type { AccountStatus, UserRole } from './enums.ts';
import {
  canAccessDistrict,
  canAccessZone,
  hasPermission,
  isAccountOperational,
  type AccessScope,
  type Permission,
} from './permissions.ts';

export type JurisdictionResolutionMode =
  | 'REQUESTED_ZONE'
  | 'REQUESTED_DISTRICT'
  | 'STATEWIDE'
  | 'ASSIGNED_DISTRICT'
  | 'ASSIGNED_ZONE';

export type JurisdictionAmbiguousMode = 'MULTI_DISTRICT' | 'MULTI_ZONE';

export type JurisdictionMissingReason =
  | 'UNAUTHENTICATED'
  | 'UNAPPROVED'
  | 'NO_ROLE'
  | 'ROLE_NO_SCOPE'
  | 'NO_JURISDICTION_ASSIGNED';

export type JurisdictionUnauthorizedReason =
  | 'PERMISSION_DENIED'
  | 'DISTRICT_ACCESS_DENIED'
  | 'ZONE_ACCESS_DENIED'
  | 'MISMATCHED_DISTRICT_ZONE';

export type DefaultJurisdictionResolution =
  | {
      status: 'RESOLVED';
      mode: JurisdictionResolutionMode;
      districtId?: string;
      zoneId?: string;
      requiresExplicitSelection: false;
    }
  | {
      status: 'AMBIGUOUS';
      mode: JurisdictionAmbiguousMode;
      candidateDistrictIds: readonly string[];
      candidateZoneIds: readonly string[];
      requiresExplicitSelection: true;
    }
  | {
      status: 'MISSING';
      reason: JurisdictionMissingReason;
    }
  | {
      status: 'UNAUTHORIZED';
      reason: JurisdictionUnauthorizedReason;
      requestedDistrictId?: string;
      requestedZoneId?: string;
    };

export interface ResolveDefaultJurisdictionParams {
  authenticated: boolean;
  status: AccountStatus | null | undefined;
  role: UserRole | null | undefined;
  scope: AccessScope | null | undefined;
  requiredPermission?: Permission;
  requestedDistrictId?: string;
  requestedZoneId?: string;
  /** Authoritative parent district ID for `requestedZoneId` (when known from DB). */
  requestedZoneParentDistrictId?: string;
  /** Optional map of assigned zoneId -> parent districtId to detect cross-district ambiguity. */
  assignedZoneParentDistrictMap?: Readonly<Record<string, string>>;
}

function uniqueNonEmpty(ids: readonly string[]): string[] {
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

/**
 * Canonical default jurisdiction resolver shared by server routes and client views.
 *
 * Security invariants:
 * - Never infers statewide access from role alone without explicit `scope.hasStatewideRead`
 *   AND `role === 'GOV_ADMIN'`.
 * - Never silently picks index 0 when a user has multiple assigned districts or zones.
 * - Never grants operational jurisdiction to unauthenticated, unapproved, null-role,
 *   or permission-lacking accounts.
 * - Rejects mismatched `requestedDistrictId` + `requestedZoneId` pairs when the zone's
 *   authoritative parent district differs from the requested district.
 */
export function resolveDefaultJurisdiction(
  params: ResolveDefaultJurisdictionParams,
): DefaultJurisdictionResolution {
  if (!params.authenticated) {
    return { status: 'MISSING', reason: 'UNAUTHENTICATED' };
  }
  if (!params.status || !isAccountOperational(params.status)) {
    return { status: 'MISSING', reason: 'UNAPPROVED' };
  }
  if (!params.role) {
    return { status: 'MISSING', reason: 'NO_ROLE' };
  }
  if (params.requiredPermission && !hasPermission(params.role, params.requiredPermission)) {
    return { status: 'UNAUTHORIZED', reason: 'PERMISSION_DENIED' };
  }
  if (!params.scope) {
    return { status: 'MISSING', reason: 'NO_JURISDICTION_ASSIGNED' };
  }

  const normalizedDistrictIds = uniqueNonEmpty(params.scope.districtIds);
  const normalizedZoneIds = uniqueNonEmpty(params.scope.zoneIds);
  const effectiveStatewide = params.scope.hasStatewideRead && params.role === 'GOV_ADMIN';

  const normalizedScope: AccessScope = {
    districtIds: normalizedDistrictIds,
    zoneIds: normalizedZoneIds,
    hasStatewideRead: effectiveStatewide,
  };

  const reqDistrictId = params.requestedDistrictId?.trim() || undefined;
  const reqZoneId = params.requestedZoneId?.trim() || undefined;

  // 1. Explicit district / zone requests must pass authorization and consistency checks.
  if (reqDistrictId && !canAccessDistrict(normalizedScope, reqDistrictId)) {
    return {
      status: 'UNAUTHORIZED',
      reason: 'DISTRICT_ACCESS_DENIED',
      requestedDistrictId: reqDistrictId,
    };
  }

  if (reqZoneId) {
    const parentDistrictId = params.requestedZoneParentDistrictId?.trim() || undefined;
    if (reqDistrictId && parentDistrictId && parentDistrictId !== reqDistrictId) {
      return {
        status: 'UNAUTHORIZED',
        reason: 'MISMATCHED_DISTRICT_ZONE',
        requestedDistrictId: reqDistrictId,
        requestedZoneId: reqZoneId,
      };
    }
    if (!canAccessZone(normalizedScope, reqZoneId, parentDistrictId)) {
      return {
        status: 'UNAUTHORIZED',
        reason: 'ZONE_ACCESS_DENIED',
        requestedDistrictId: reqDistrictId,
        requestedZoneId: reqZoneId,
      };
    }
    return {
      status: 'RESOLVED',
      mode: 'REQUESTED_ZONE',
      districtId: reqDistrictId ?? parentDistrictId,
      zoneId: reqZoneId,
      requiresExplicitSelection: false,
    };
  }

  if (reqDistrictId) {
    return {
      status: 'RESOLVED',
      mode: 'REQUESTED_DISTRICT',
      districtId: reqDistrictId,
      requiresExplicitSelection: false,
    };
  }

  // 2. Non-operational roles without GIS/operational scope must not receive default jurisdiction.
  if (params.role === 'SYSTEM_ADMIN' && normalizedDistrictIds.length === 0 && normalizedZoneIds.length === 0) {
    return { status: 'MISSING', reason: 'ROLE_NO_SCOPE' };
  }

  // 3. Explicit statewide scope (GOV_ADMIN only).
  if (effectiveStatewide) {
    return {
      status: 'RESOLVED',
      mode: 'STATEWIDE',
      requiresExplicitSelection: false,
    };
  }

  // 4. Missing jurisdiction assignments — fail closed, never promote to statewide.
  if (normalizedDistrictIds.length === 0 && normalizedZoneIds.length === 0) {
    return { status: 'MISSING', reason: 'NO_JURISDICTION_ASSIGNED' };
  }

  // 5. Multiple district assignments — do not silently choose the first district.
  if (normalizedDistrictIds.length > 1) {
    return {
      status: 'AMBIGUOUS',
      mode: 'MULTI_DISTRICT',
      candidateDistrictIds: normalizedDistrictIds,
      candidateZoneIds: normalizedZoneIds,
      requiresExplicitSelection: true,
    };
  }

  // 6. Exactly one assigned district — verify no assigned zone belongs to a different district.
  if (normalizedDistrictIds.length === 1) {
    const soleDistrictId = normalizedDistrictIds[0];
    if (params.assignedZoneParentDistrictMap && normalizedZoneIds.length > 0) {
      const otherDistricts = new Set<string>();
      for (const zId of normalizedZoneIds) {
        const parent = params.assignedZoneParentDistrictMap[zId];
        if (parent && parent !== soleDistrictId) {
          otherDistricts.add(parent);
        }
      }
      if (otherDistricts.size > 0) {
        return {
          status: 'AMBIGUOUS',
          mode: 'MULTI_DISTRICT',
          candidateDistrictIds: uniqueNonEmpty([soleDistrictId, ...otherDistricts]),
          candidateZoneIds: normalizedZoneIds,
          requiresExplicitSelection: true,
        };
      }
    }
    return {
      status: 'RESOLVED',
      mode: 'ASSIGNED_DISTRICT',
      districtId: soleDistrictId,
      requiresExplicitSelection: false,
    };
  }

  // 7. Zone-only assignments (no districtIds).
  if (normalizedZoneIds.length === 1) {
    const soleZoneId = normalizedZoneIds[0];
    return {
      status: 'RESOLVED',
      mode: 'ASSIGNED_ZONE',
      districtId: params.assignedZoneParentDistrictMap?.[soleZoneId],
      zoneId: soleZoneId,
      requiresExplicitSelection: false,
    };
  }

  return {
    status: 'AMBIGUOUS',
    mode: 'MULTI_ZONE',
    candidateDistrictIds: normalizedDistrictIds,
    candidateZoneIds: normalizedZoneIds,
    requiresExplicitSelection: true,
  };
}

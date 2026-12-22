import { describe, expect, it } from 'vitest';
import { resolveDefaultJurisdiction } from '../../shared/jurisdiction.ts';
import { PERMISSIONS } from '../../shared/permissions.ts';
import { buildAccessScope } from '../../server/services/authentication.service.ts';
import type { ProvisionedUserRecord } from '../../server/auth/user-provisioning.ts';

const DIST_A = '11111111-1111-4111-8111-111111111111';
const DIST_B = '22222222-2222-4222-8222-222222222222';
const ZONE_A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ZONE_A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const ZONE_B1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('resolveDefaultJurisdiction (Stage 9 Issue 3)', () => {
  it('resolves GOV_ADMIN with explicit statewide scope to STATEWIDE', () => {
    const res = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'GOV_ADMIN',
      scope: { districtIds: [], zoneIds: [], hasStatewideRead: true },
      requiredPermission: PERMISSIONS.GIS_READ,
    });
    expect(res).toEqual({
      status: 'RESOLVED',
      mode: 'STATEWIDE',
      requiresExplicitSelection: false,
    });
  });

  it('never promotes non-GOV_ADMIN roles to statewide even if hasStatewideRead is true', () => {
    const res = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [], zoneIds: [], hasStatewideRead: true },
      requiredPermission: PERMISSIONS.GIS_READ,
    });
    expect(res).toEqual({
      status: 'MISSING',
      reason: 'NO_JURISDICTION_ASSIGNED',
    });
  });

  it('resolves sole assigned district and sole assigned zone safely', () => {
    const distRes = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [DIST_A], zoneIds: [], hasStatewideRead: false },
      requiredPermission: PERMISSIONS.GIS_READ,
    });
    expect(distRes).toEqual({
      status: 'RESOLVED',
      mode: 'ASSIGNED_DISTRICT',
      districtId: DIST_A,
      requiresExplicitSelection: false,
    });

    const zoneRes = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [], zoneIds: [ZONE_A1], hasStatewideRead: false },
      requiredPermission: PERMISSIONS.GIS_READ,
      assignedZoneParentDistrictMap: { [ZONE_A1]: DIST_A },
    });
    expect(zoneRes).toEqual({
      status: 'RESOLVED',
      mode: 'ASSIGNED_ZONE',
      districtId: DIST_A,
      zoneId: ZONE_A1,
      requiresExplicitSelection: false,
    });
  });

  it('returns AMBIGUOUS instead of silently picking index 0 for multi-district or multi-zone assignments', () => {
    const multiDist = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [DIST_A, DIST_B], zoneIds: [], hasStatewideRead: false },
      requiredPermission: PERMISSIONS.GIS_READ,
    });
    expect(multiDist).toEqual({
      status: 'AMBIGUOUS',
      mode: 'MULTI_DISTRICT',
      candidateDistrictIds: [DIST_A, DIST_B],
      candidateZoneIds: [],
      requiresExplicitSelection: true,
    });

    const multiZone = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [], zoneIds: [ZONE_A1, ZONE_A2], hasStatewideRead: false },
      requiredPermission: PERMISSIONS.GIS_READ,
    });
    expect(multiZone).toEqual({
      status: 'AMBIGUOUS',
      mode: 'MULTI_ZONE',
      candidateDistrictIds: [],
      candidateZoneIds: [ZONE_A1, ZONE_A2],
      requiresExplicitSelection: true,
    });
  });

  it('detects cross-district ambiguity when an assigned zone belongs to a different district', () => {
    const res = resolveDefaultJurisdiction({
      authenticated: true,
      status: 'APPROVED',
      role: 'ENGINEER',
      scope: { districtIds: [DIST_A], zoneIds: [ZONE_B1], hasStatewideRead: false },
      requiredPermission: PERMISSIONS.GIS_READ,
      assignedZoneParentDistrictMap: { [ZONE_B1]: DIST_B },
    });
    expect(res).toEqual({
      status: 'AMBIGUOUS',
      mode: 'MULTI_DISTRICT',
      candidateDistrictIds: [DIST_A, DIST_B],
      candidateZoneIds: [ZONE_B1],
      requiresExplicitSelection: true,
    });
  });

  it('rejects unauthorized cross-district, cross-zone, and mismatched district+zone requests', () => {
    const scope = { districtIds: [DIST_A], zoneIds: [ZONE_A1], hasStatewideRead: false };

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'ENGINEER',
        scope,
        requiredPermission: PERMISSIONS.GIS_READ,
        requestedDistrictId: DIST_B,
      }),
    ).toEqual({
      status: 'UNAUTHORIZED',
      reason: 'DISTRICT_ACCESS_DENIED',
      requestedDistrictId: DIST_B,
    });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'ENGINEER',
        scope,
        requiredPermission: PERMISSIONS.GIS_READ,
        requestedZoneId: ZONE_B1,
        requestedZoneParentDistrictId: DIST_B,
      }),
    ).toEqual({
      status: 'UNAUTHORIZED',
      reason: 'ZONE_ACCESS_DENIED',
      requestedDistrictId: undefined,
      requestedZoneId: ZONE_B1,
    });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'GOV_ADMIN',
        scope: { districtIds: [], zoneIds: [], hasStatewideRead: true },
        requiredPermission: PERMISSIONS.GIS_READ,
        requestedDistrictId: DIST_A,
        requestedZoneId: ZONE_B1,
        requestedZoneParentDistrictId: DIST_B,
      }),
    ).toEqual({
      status: 'UNAUTHORIZED',
      reason: 'MISMATCHED_DISTRICT_ZONE',
      requestedDistrictId: DIST_A,
      requestedZoneId: ZONE_B1,
    });
  });

  it('fails closed for unauthenticated, unapproved, null-role, SYSTEM_ADMIN, FIELD_OFFICER, and missing assignments', () => {
    const baseScope = { districtIds: [DIST_A], zoneIds: [ZONE_A1], hasStatewideRead: false };

    expect(
      resolveDefaultJurisdiction({
        authenticated: false,
        status: 'APPROVED',
        role: 'ENGINEER',
        scope: baseScope,
      }),
    ).toEqual({ status: 'MISSING', reason: 'UNAUTHENTICATED' });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'PENDING_APPROVAL',
        role: 'ENGINEER',
        scope: baseScope,
      }),
    ).toEqual({ status: 'MISSING', reason: 'UNAPPROVED' });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: null,
        scope: baseScope,
      }),
    ).toEqual({ status: 'MISSING', reason: 'NO_ROLE' });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'FIELD_OFFICER',
        scope: baseScope,
        requiredPermission: PERMISSIONS.GIS_READ,
      }),
    ).toEqual({ status: 'UNAUTHORIZED', reason: 'PERMISSION_DENIED' });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'SYSTEM_ADMIN',
        scope: { districtIds: [], zoneIds: [], hasStatewideRead: false },
      }),
    ).toEqual({ status: 'MISSING', reason: 'ROLE_NO_SCOPE' });

    expect(
      resolveDefaultJurisdiction({
        authenticated: true,
        status: 'APPROVED',
        role: 'ENGINEER',
        scope: { districtIds: [], zoneIds: [], hasStatewideRead: false },
        requiredPermission: PERMISSIONS.GIS_READ,
      }),
    ).toEqual({ status: 'MISSING', reason: 'NO_JURISDICTION_ASSIGNED' });
  });

  it('buildAccessScope trims and deduplicates assigned district and zone IDs', async () => {
    const now = new Date();
    const record: ProvisionedUserRecord = {
      id: 'u-1',
      firebaseUid: 'fb-1',
      email: 'eng@tn.gov.in',
      fullName: 'Engineer',
      role: 'ENGINEER',
      status: 'APPROVED',
      departmentId: 'd-1',
      preferredLocale: 'en',
      approvedAt: now,
      lastLoginAt: now,
    };
    const scope = buildAccessScope(record, {
      districtIds: [` ${DIST_A} `, DIST_A, '', '   ', DIST_B],
      zoneIds: [ZONE_A1, ` ${ZONE_A1} `, ''],
    });
    expect(scope).toEqual({
      districtIds: [DIST_A, DIST_B],
      zoneIds: [ZONE_A1],
      hasStatewideRead: false,
    });
  });
});

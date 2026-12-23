import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  canAccessDistrict,
  canAccessZone,
  hasPermission,
  isAccountOperational,
} from '../../shared/permissions.ts';
import { isAccountStatusTransitionAllowed } from '../../server/services/user-approval.service.ts';
import { shouldCheckTokenRevocation } from '../../server/auth/token-verification.ts';

describe('Role-based permission matrix (strict separation)', () => {
  it('separates SYSTEM_ADMIN from operational water-management permissions', () => {
    expect(hasPermission('SYSTEM_ADMIN', PERMISSIONS.USERS_APPROVE)).toBe(true);
    expect(hasPermission('SYSTEM_ADMIN', PERMISSIONS.AUDIT_LOGS_READ)).toBe(true);
    expect(hasPermission('SYSTEM_ADMIN', PERMISSIONS.COMMAND_CENTRE_READ)).toBe(false);
    expect(hasPermission('SYSTEM_ADMIN', PERMISSIONS.WATER_BALANCE_WRITE)).toBe(false);
    expect(hasPermission('SYSTEM_ADMIN', PERMISSIONS.INSPECTIONS_ASSIGN)).toBe(false);
  });

  it('prevents GOV_ADMIN from managing users or system settings', () => {
    expect(hasPermission('GOV_ADMIN', PERMISSIONS.COMMAND_CENTRE_READ)).toBe(true);
    expect(hasPermission('GOV_ADMIN', PERMISSIONS.DISTRICTS_COMPARE)).toBe(true);
    expect(hasPermission('GOV_ADMIN', PERMISSIONS.USERS_APPROVE)).toBe(false);
    expect(hasPermission('GOV_ADMIN', PERMISSIONS.SETTINGS_MANAGE)).toBe(false);
    expect(hasPermission('GOV_ADMIN', PERMISSIONS.DEPARTMENTS_MANAGE)).toBe(false);
  });

  it('scopes ENGINEER and FIELD_OFFICER appropriately', () => {
    expect(hasPermission('ENGINEER', PERMISSIONS.INSPECTIONS_ASSIGN)).toBe(true);
    expect(hasPermission('ENGINEER', PERMISSIONS.INSPECTIONS_VERIFY)).toBe(true);
    expect(hasPermission('ENGINEER', PERMISSIONS.USERS_APPROVE)).toBe(false);

    expect(hasPermission('FIELD_OFFICER', PERMISSIONS.INSPECTIONS_EXECUTE)).toBe(true);
    expect(hasPermission('FIELD_OFFICER', PERMISSIONS.MEDIA_UPLOAD)).toBe(true);
    expect(hasPermission('FIELD_OFFICER', PERMISSIONS.INSPECTIONS_ASSIGN)).toBe(false);
    expect(hasPermission('FIELD_OFFICER', PERMISSIONS.INSPECTIONS_VERIFY)).toBe(false);
    expect(hasPermission('FIELD_OFFICER', PERMISSIONS.WATER_BALANCE_READ)).toBe(false);
  });

  it('treats only APPROVED accounts as operational', () => {
    expect(isAccountOperational('APPROVED')).toBe(true);
    expect(isAccountOperational('PENDING_APPROVAL')).toBe(false);
    expect(isAccountOperational('REJECTED')).toBe(false);
    expect(isAccountOperational('SUSPENDED')).toBe(false);
  });
});

describe('Jurisdiction scope helpers', () => {
  it('enforces district and zone isolation fail-closed', () => {
    const emptyScope = { districtIds: [], zoneIds: [], hasStatewideRead: false };
    expect(canAccessDistrict(emptyScope, 'd-chennai')).toBe(false);
    expect(canAccessZone(emptyScope, 'z-1')).toBe(false);

    const engineerScope = { districtIds: [], zoneIds: ['z-che-01'], hasStatewideRead: false };
    expect(canAccessZone(engineerScope, 'z-che-01')).toBe(true);
    expect(canAccessZone(engineerScope, 'z-mdu-01')).toBe(false);

    const districtAdminScope = { districtIds: ['d-cbe'], zoneIds: [], hasStatewideRead: false };
    expect(canAccessDistrict(districtAdminScope, 'd-cbe')).toBe(true);
    expect(canAccessDistrict(districtAdminScope, 'd-che')).toBe(false);
    expect(canAccessZone(districtAdminScope, 'z-cbe-01', 'd-cbe')).toBe(true);
    expect(canAccessZone(districtAdminScope, 'z-che-01', 'd-che')).toBe(false);

    const statewideScope = { districtIds: [], zoneIds: [], hasStatewideRead: true };
    expect(canAccessDistrict(statewideScope, 'd-try')).toBe(true);
    expect(canAccessZone(statewideScope, 'z-try-01')).toBe(true);
  });
});

describe('Account status lifecycle transitions', () => {
  it('permits valid approval/rejection/suspension transitions and blocks invalid jumps', () => {
    expect(isAccountStatusTransitionAllowed('PENDING_APPROVAL', 'APPROVED')).toBe(true);
    expect(isAccountStatusTransitionAllowed('PENDING_APPROVAL', 'REJECTED')).toBe(true);
    expect(isAccountStatusTransitionAllowed('PENDING_APPROVAL', 'SUSPENDED')).toBe(false);
    expect(isAccountStatusTransitionAllowed('APPROVED', 'SUSPENDED')).toBe(true);
    expect(isAccountStatusTransitionAllowed('APPROVED', 'REJECTED')).toBe(false);
    expect(isAccountStatusTransitionAllowed('SUSPENDED', 'APPROVED')).toBe(true);
    expect(isAccountStatusTransitionAllowed('REJECTED', 'APPROVED')).toBe(true);
  });
});

describe('Firebase ID token revocation check policy', () => {
  it('enables revocation checks when service account or Cloud Run credentials are present', () => {
    expect(shouldCheckTokenRevocation({})).toBe(false);
    expect(shouldCheckTokenRevocation({ GOOGLE_APPLICATION_CREDENTIALS: '   ' })).toBe(false);
    expect(shouldCheckTokenRevocation({ GOOGLE_APPLICATION_CREDENTIALS: '/secrets/sa.json' })).toBe(true);
    expect(shouldCheckTokenRevocation({ K_SERVICE: 'neerguard-prod' })).toBe(true);
  });
});

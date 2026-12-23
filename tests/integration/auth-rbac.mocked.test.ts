import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AdminUserSummaryDto } from '../../shared/auth.ts';
import type { AccountStatus, UserRole } from '../../shared/enums.ts';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { AppError } from '../../server/middleware/error-handler.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';
import {
  UserApprovalService,
  isAccountStatusTransitionAllowed,
  type ApprovalStore,
} from '../../server/services/user-approval.service.ts';
import { resolveInitialAccountAssignment } from '../../server/db/utils/bootstrap-admin.ts';

/**
 * MOCKED AUTH / RBAC / JURISDICTION INTEGRATION TESTS
 *
 * Uses deterministic in-memory TokenVerifier and stores to exercise the real
 * Express middleware pipeline without requiring live Firebase or PostgreSQL.
 * Real Firebase Admin token verification & live PostgreSQL queries are NOT
 * exercised in this file.
 */
const DISTRICT_CHENNAI = '11111111-1111-4111-8111-111111111101';
const DISTRICT_MADURAI = '11111111-1111-4111-8111-111111111102';
const ZONE_CHE_01 = '22222222-2222-4222-8222-222222222201';
const ZONE_MDU_01 = '22222222-2222-4222-8222-222222222202';

function createTestHarness() {
  const bootstrapEnv = 'bootstrap.admin@example.gov.in';
  const usersByUid = new Map<string, ProvisionedUserRecord>();
  const scopesByUserId = new Map<string, { districtIds: string[]; zoneIds: string[] }>();
  const auditEvents: Record<string, unknown>[] = [];
  let seq = 1;

  const tokenMap = new Map<string, VerifiedIdentity>([
    [
      'tok-sysadmin',
      {
        firebaseUid: 'uid-sysadmin',
        email: 'bootstrap.admin@example.gov.in',
        emailVerified: true,
        fullName: 'Bootstrap SysAdmin',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-gov-chennai',
      {
        firebaseUid: 'uid-gov-che',
        email: 'gov.che@example.gov.in',
        emailVerified: true,
        fullName: 'Chennai Gov Admin',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-eng-che',
      {
        firebaseUid: 'uid-eng-che',
        email: 'eng.che@example.gov.in',
        emailVerified: true,
        fullName: 'Chennai Engineer',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-field',
      {
        firebaseUid: 'uid-field',
        email: 'field@example.gov.in',
        emailVerified: true,
        fullName: 'Field Officer',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-pending',
      {
        firebaseUid: 'uid-pending',
        email: 'pending@example.gov.in',
        emailVerified: true,
        fullName: 'Pending Applicant',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-unverified',
      {
        firebaseUid: 'uid-unverified',
        email: 'bootstrap.admin@example.gov.in',
        emailVerified: false,
        fullName: 'Unverified Spoof',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-unknown',
      {
        firebaseUid: 'uid-unknown',
        email: 'ghost@example.gov.in',
        emailVerified: true,
        fullName: 'Unknown User',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
    [
      'tok-suspended',
      {
        firebaseUid: 'uid-suspended',
        email: 'suspended@example.gov.in',
        emailVerified: true,
        fullName: 'Suspended User',
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      },
    ],
  ]);

  // Seed pre-existing users
  const seedUser = (
    id: string,
    firebaseUid: string,
    email: string,
    role: UserRole | null,
    status: AccountStatus,
    scopes: { districtIds: string[]; zoneIds: string[] },
  ) => {
    usersByUid.set(firebaseUid, {
      id,
      firebaseUid,
      email,
      fullName: email,
      role,
      status,
      departmentId: null,
      preferredLocale: 'en',
      approvedAt: status === 'APPROVED' ? new Date() : null,
      lastLoginAt: new Date(),
    });
    scopesByUserId.set(id, scopes);
  };

  seedUser('33333333-3333-4333-8333-333333333301', 'uid-gov-che', 'gov.che@example.gov.in', 'GOV_ADMIN', 'APPROVED', {
    districtIds: [DISTRICT_CHENNAI],
    zoneIds: [],
  });
  seedUser('33333333-3333-4333-8333-333333333302', 'uid-eng-che', 'eng.che@example.gov.in', 'ENGINEER', 'APPROVED', {
    districtIds: [],
    zoneIds: [ZONE_CHE_01],
  });
  seedUser('33333333-3333-4333-8333-333333333303', 'uid-field', 'field@example.gov.in', 'FIELD_OFFICER', 'APPROVED', {
    districtIds: [],
    zoneIds: [ZONE_CHE_01],
  });
  seedUser('33333333-3333-4333-8333-333333333304', 'uid-pending', 'pending@example.gov.in', null, 'PENDING_APPROVAL', {
    districtIds: [],
    zoneIds: [],
  });
  seedUser('33333333-3333-4333-8333-333333333305', 'uid-suspended', 'suspended@example.gov.in', null, 'SUSPENDED', {
    districtIds: [],
    zoneIds: [],
  });

  const tokenVerifier: TokenVerifier = {
    async verifyIdToken(token: string) {
      if (token === 'tok-expired') {
        throw new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired.');
      }
      const identity = tokenMap.get(token);
      if (!identity) {
        throw new AppError(401, 'TOKEN_INVALID', 'Authentication token is invalid.');
      }
      return identity;
    },
  };

  const provisioner: UserProvisioner = {
    async findByFirebaseUid(uid) {
      return usersByUid.get(uid) ?? null;
    },
    async syncOnSession({ identity, preferredLocale }) {
      const existing = usersByUid.get(identity.firebaseUid);
      if (existing) {
        existing.lastLoginAt = new Date();
        return existing;
      }
      const decision = resolveInitialAccountAssignment({
        email: identity.email,
        emailVerified: identity.emailVerified,
        bootstrapAllowlistEnv: bootstrapEnv,
      });
      const id = `33333333-3333-4333-8333-3333333334${String(seq++).padStart(2, '0')}`;
      const record: ProvisionedUserRecord = {
        id,
        firebaseUid: identity.firebaseUid,
        email: identity.email,
        fullName: identity.fullName,
        role: decision.role,
        status: decision.status,
        departmentId: null,
        preferredLocale: preferredLocale ?? 'en',
        approvedAt: decision.status === 'APPROVED' ? new Date() : null,
        lastLoginAt: new Date(),
      };
      usersByUid.set(identity.firebaseUid, record);
      scopesByUserId.set(id, { districtIds: [], zoneIds: [] });
      return record;
    },
    async getScopes(userId) {
      return scopesByUserId.get(userId) ?? { districtIds: [], zoneIds: [] };
    },
  };

  const findRecordById = (userId: string) =>
    [...usersByUid.values()].find((u) => u.id === userId) ?? null;

  const toSummary = (u: ProvisionedUserRecord): AdminUserSummaryDto => {
    const scope = scopesByUserId.get(u.id) ?? { districtIds: [], zoneIds: [] };
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      status: u.status,
      departmentId: u.departmentId,
      districtIds: scope.districtIds,
      zoneIds: scope.zoneIds,
      createdAt: new Date().toISOString(),
      approvedAt: u.approvedAt ? u.approvedAt.toISOString() : null,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    };
  };

  const approvalStore: ApprovalStore = {
    async listUsers({ status, role }) {
      const list = [...usersByUid.values()]
        .filter((u) => (!status || u.status === status) && (!role || u.role === role))
        .map(toSummary);
      return { users: list, total: list.length };
    },
    async getUserById(userId) {
      const u = findRecordById(userId);
      return u ? toSummary(u) : null;
    },
    async applyApprovalTransition(params) {
      const target = findRecordById(params.targetUserId);
      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Target user account was not found.');
      }
      if (!isAccountStatusTransitionAllowed(target.status, params.nextStatus)) {
        throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Invalid transition.');
      }
      target.status = params.nextStatus;
      target.role = params.nextRole;
      if (params.districtIds !== undefined || params.zoneIds !== undefined) {
        const cur = scopesByUserId.get(target.id) ?? { districtIds: [], zoneIds: [] };
        scopesByUserId.set(target.id, {
          districtIds: params.districtIds ?? cur.districtIds,
          zoneIds: params.zoneIds ?? cur.zoneIds,
        });
      }
      auditEvents.push({ action: params.action, targetUserId: target.id, nextStatus: params.nextStatus });
      return toSummary(target);
    },
  };

  const auditRecorder: SecurityAuditRecorder = {
    async record(entry) {
      auditEvents.push(entry as unknown as Record<string, unknown>);
    },
  };

  const authService = createAuthenticationService(provisioner);
  const approvalService = new UserApprovalService(approvalStore);
  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    APP_URL: 'http://localhost:3000',
    BOOTSTRAP_ADMIN_EMAILS: bootstrapEnv,
  });

  const app = createApiApp(env, {
    tokenVerifier,
    authService,
    approvalService,
    auditRecorder,
    resolveZoneParentDistrict: async (zoneId) =>
      zoneId === ZONE_CHE_01 ? DISTRICT_CHENNAI : zoneId === ZONE_MDU_01 ? DISTRICT_MADURAI : undefined,
  });

  return { app, auditEvents };
}

describe('Mocked Auth, Approval, RBAC & Jurisdiction Pipeline', () => {
  it('rejects missing, invalid, and expired tokens without logging raw tokens', async () => {
    const { app, auditEvents } = createTestHarness();

    const missing = await request(app).get('/api/v1/auth/me');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('AUTH_REQUIRED');

    const invalid = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer secret-bad-token');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('TOKEN_INVALID');

    const expired = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer tok-expired');
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');

    expect(JSON.stringify(auditEvents)).not.toContain('secret-bad-token');
  });

  it('blocks unknown, pending, and suspended accounts from protected endpoints', async () => {
    const { app } = createTestHarness();

    const unknown = await request(app)
      .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
      .set('Authorization', 'Bearer tok-unknown');
    expect(unknown.status).toBe(403);
    expect(unknown.body.error.code).toBe('ACCOUNT_NOT_REGISTERED');

    const pending = await request(app)
      .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
      .set('Authorization', 'Bearer tok-pending');
    expect(pending.status).toBe(403);
    expect(pending.body.error.code).toBe('ACCOUNT_PENDING_APPROVAL');

    const suspended = await request(app)
      .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
      .set('Authorization', 'Bearer tok-suspended');
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('blocks client privilege-escalation payloads on /api/v1/auth/session', async () => {
    const { app } = createTestHarness();

    const res = await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-pending')
      .send({ role: 'SYSTEM_ADMIN', status: 'APPROVED' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('enforces bootstrap admin rules: allowlisted verified OK, unverified email blocked, repeated login idempotent', async () => {
    const { app } = createTestHarness();

    const spoof = await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-unverified')
      .send({});
    expect(spoof.status).toBe(200);
    expect(spoof.body.data.status).toBe('PENDING_APPROVAL');
    expect(spoof.body.data.role).toBeNull();

    const admin1 = await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({});
    expect(admin1.status).toBe(200);
    expect(admin1.body.data.status).toBe('APPROVED');
    expect(admin1.body.data.role).toBe('SYSTEM_ADMIN');

    // Repeated login returns same identity & role
    const admin2 = await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({});
    expect(admin2.body.data.id).toBe(admin1.body.data.id);
    expect(admin2.body.data.role).toBe('SYSTEM_ADMIN');
  });

  it('enforces strict district and zone isolation against IDOR parameter manipulation', async () => {
    const { app } = createTestHarness();

    // GOV_ADMIN assigned to Chennai can access Chennai, NOT Madurai
    expect(
      (
        await request(app)
          .get(`/api/v1/districts/${DISTRICT_CHENNAI}/access-check`)
          .set('Authorization', 'Bearer tok-gov-chennai')
      ).status,
    ).toBe(200);

    expect(
      (
        await request(app)
          .get(`/api/v1/districts/${DISTRICT_MADURAI}/access-check`)
          .set('Authorization', 'Bearer tok-gov-chennai')
      ).status,
    ).toBe(403);

    // ENGINEER assigned to ZONE_CHE_01 can access ZONE_CHE_01, NOT ZONE_MDU_01
    expect(
      (
        await request(app)
          .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
          .set('Authorization', 'Bearer tok-eng-che')
      ).status,
    ).toBe(200);

    expect(
      (
        await request(app)
          .get(`/api/v1/zones/${ZONE_MDU_01}/access-check`)
          .set('Authorization', 'Bearer tok-eng-che')
      ).status,
    ).toBe(403);

    // FIELD_OFFICER cannot read water-balance zone endpoints
    expect(
      (
        await request(app)
          .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
          .set('Authorization', 'Bearer tok-field')
      ).status,
    ).toBe(403);
  });

  it('executes full SYSTEM_ADMIN approval lifecycle and blocks self-modification & non-admin approval', async () => {
    const { app } = createTestHarness();

    // Provision bootstrap sysadmin first
    const sysRes = await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({});
    const sysAdminId = sysRes.body.data.id as string;

    // SYSTEM_ADMIN cannot access operational district endpoints
    expect(
      (
        await request(app)
          .get(`/api/v1/districts/${DISTRICT_CHENNAI}/access-check`)
          .set('Authorization', 'Bearer tok-sysadmin')
      ).status,
    ).toBe(403);

    // GOV_ADMIN cannot approve users
    expect(
      (
        await request(app)
          .post('/api/v1/admin/users/33333333-3333-4333-8333-333333333304/approve')
          .set('Authorization', 'Bearer tok-gov-chennai')
          .send({ role: 'ENGINEER' })
      ).status,
    ).toBe(403);

    // SYSTEM_ADMIN cannot suspend self
    const selfSuspend = await request(app)
      .post(`/api/v1/admin/users/${sysAdminId}/suspend`)
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({ reason: 'Testing self-suspension guard' });
    expect(selfSuspend.status).toBe(403);
    expect(selfSuspend.body.error.code).toBe('SELF_MODIFICATION_FORBIDDEN');

    // Approve pending user -> ENGINEER assigned to ZONE_CHE_01
    const approve = await request(app)
      .post('/api/v1/admin/users/33333333-3333-4333-8333-333333333304/approve')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({ role: 'ENGINEER', zoneIds: [ZONE_CHE_01], reason: 'Verified department ID' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.status).toBe('APPROVED');
    expect(approve.body.data.role).toBe('ENGINEER');

    // Now approved user can access assigned zone, still denied Madurai
    expect(
      (
        await request(app)
          .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
          .set('Authorization', 'Bearer tok-pending')
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/zones/${ZONE_MDU_01}/access-check`)
          .set('Authorization', 'Bearer tok-pending')
      ).status,
    ).toBe(403);

    // Suspend user -> immediately loses operational access
    const suspend = await request(app)
      .post('/api/v1/admin/users/33333333-3333-4333-8333-333333333304/suspend')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({ reason: 'Temporary transfer review' });
    expect(suspend.status).toBe(200);
    expect(suspend.body.data.status).toBe('SUSPENDED');

    const blockedAfterSuspend = await request(app)
      .get(`/api/v1/zones/${ZONE_CHE_01}/access-check`)
      .set('Authorization', 'Bearer tok-pending');
    expect(blockedAfterSuspend.status).toBe(403);
    expect(blockedAfterSuspend.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('rejects malformed user UUID params with 400 and enforces strict RBAC on admin settings/departments', async () => {
    const { app } = createTestHarness();

    await request(app)
      .post('/api/v1/auth/session')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({});

    const badGet = await request(app)
      .get('/api/v1/admin/users/not-a-uuid')
      .set('Authorization', 'Bearer tok-sysadmin');
    expect(badGet.status).toBe(400);
    expect(badGet.body.error.code).toBe('VALIDATION_ERROR');

    const badApprove = await request(app)
      .post('/api/v1/admin/users/not-a-uuid/approve')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({ role: 'ENGINEER' });
    expect(badApprove.status).toBe(400);
    expect(badApprove.body.error.code).toBe('VALIDATION_ERROR');

    const badSuspend = await request(app)
      .post('/api/v1/admin/users/not-a-uuid/suspend')
      .set('Authorization', 'Bearer tok-sysadmin')
      .send({ reason: 'Invalid ID test' });
    expect(badSuspend.status).toBe(400);
    expect(badSuspend.body.error.code).toBe('VALIDATION_ERROR');

    // Admin system data-mode route allows SYSTEM_ADMIN, denies GOV_ADMIN and unauthenticated
    expect((await request(app).get('/api/v1/admin/system/data-mode')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/system/data-mode')
          .set('Authorization', 'Bearer tok-gov-chennai')
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/system/data-mode')
          .set('Authorization', 'Bearer tok-sysadmin')
      ).status,
    ).toBe(200);

    // GOV_ADMIN cannot read admin departments management endpoint
    expect(
      (
        await request(app)
          .get('/api/v1/admin/departments')
          .set('Authorization', 'Bearer tok-gov-chennai')
      ).status,
    ).toBe(403);
  });
});

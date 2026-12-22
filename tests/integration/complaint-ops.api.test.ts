import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import { SEED_DISTRICTS } from '../../server/db/seed/districts.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { CitizenPortalService } from '../../server/services/citizen-portal.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';

const DIST_CHE = SEED_DISTRICTS.find((d) => d.code === 'TN-CHE')!.id;
const DIST_MDU = SEED_DISTRICTS.find((d) => d.code === 'TN-MDU')!.id;
const DIST_CBE = SEED_DISTRICTS.find((d) => d.code === 'TN-CBE')!.id;

function makeUsers(): Record<
  string,
  { user: ProvisionedUserRecord; scopes: { districtIds: string[]; zoneIds: string[] } }
> {
  const now = new Date();
  return {
    gov: {
      user: {
        id: 'u-gov-che',
        firebaseUid: 'fb-gov',
        email: 'gov@tn.gov.in',
        fullName: 'District Collector',
        role: 'GOV_ADMIN',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_CHE, DIST_CBE], zoneIds: [] },
    },
    engChe: {
      user: {
        id: 'u-eng-che',
        firebaseUid: 'fb-eng-che',
        email: 'eng.che@tn.gov.in',
        fullName: 'Chennai Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_CHE], zoneIds: [] },
    },
    fieldChe: {
      user: {
        id: 'u-field-che',
        firebaseUid: 'fb-field-che',
        email: 'field.che@tn.gov.in',
        fullName: 'Field Officer',
        role: 'FIELD_OFFICER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'ta',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_CHE], zoneIds: [] },
    },
    engMdu: {
      user: {
        id: 'u-eng-mdu',
        firebaseUid: 'fb-eng-mdu',
        email: 'eng.mdu@tn.gov.in',
        fullName: 'Madurai Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd2',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_MDU], zoneIds: [] },
    },
    sys: {
      user: {
        id: 'u-sys',
        firebaseUid: 'fb-sys',
        email: 'sys@tn.gov.in',
        fullName: 'System Admin',
        role: 'SYSTEM_ADMIN',
        status: 'APPROVED',
        departmentId: null,
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [], zoneIds: [] },
    },
  };
}

function makeTestHarness() {
  const users = makeUsers();
  const auditEvents: Array<{ action: string; resourceId?: string | null; outcome: string }> = [];
  const citizenPortalService = new CitizenPortalService();

  const tokenVerifier: TokenVerifier = {
    async verifyIdToken(idToken: string): Promise<VerifiedIdentity> {
      const entry = users[idToken];
      if (!entry) throw new Error('invalid token');
      const nowSec = Math.floor(Date.now() / 1000);
      return {
        firebaseUid: entry.user.firebaseUid,
        email: entry.user.email,
        emailVerified: true,
        fullName: entry.user.fullName,
        authTimeSeconds: nowSec,
        issuedAtSeconds: nowSec,
      };
    },
  };

  const provisioner: UserProvisioner = {
    async findByFirebaseUid(fbUid) {
      return Object.values(users).find((u) => u.user.firebaseUid === fbUid)?.user ?? null;
    },
    async syncOnSession({ identity }) {
      return Object.values(users).find((u) => u.user.firebaseUid === identity.firebaseUid)!.user;
    },
    async getScopes(userId) {
      return Object.values(users).find((u) => u.user.id === userId)!.scopes;
    },
  };

  const auditRecorder: SecurityAuditRecorder = {
    async record(entry) {
      auditEvents.push({
        action: entry.action,
        resourceId: entry.resourceId,
        outcome: entry.outcome,
      });
    },
  };

  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    APP_URL: 'http://localhost:3000',
    SQL_HOST: '',
    SQL_DB_NAME: '',
    SQL_USER: '',
    FIREBASE_PROJECT_ID: '',
    GEMINI_API_KEY: '',
  });

  const app = createApiApp(env, {
    tokenVerifier,
    authService: createAuthenticationService(provisioner),
    citizenPortalService,
    auditRecorder,
  });

  return { app, auditEvents };
}

describe('/api/v1/complaints operations workflow, RBAC, concurrency, and public privacy', () => {
  it('blocks unauthenticated callers (401) and SYSTEM_ADMIN (403)', async () => {
    const { app } = makeTestHarness();

    const unauth = await request(app).get('/api/v1/complaints');
    expect(unauth.status).toBe(401);

    const sysAdmin = await request(app)
      .get('/api/v1/complaints')
      .set('Authorization', 'Bearer sys');
    expect(sysAdmin.status).toBe(403);
    expect(sysAdmin.body.error.code).toBe('INSUFFICIENT_PERMISSION');
  });

  it('enforces district jurisdiction isolation on internal reads', async () => {
    const { app } = makeTestHarness();

    // Madurai engineer cannot access Chennai complaint NG-TN-2026-1001
    const denied = await request(app)
      .get('/api/v1/complaints/NG-TN-2026-1001')
      .set('Authorization', 'Bearer engMdu');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('DISTRICT_ACCESS_DENIED');

    // Madurai engineer list includes only Madurai complaints
    const list = await request(app)
      .get('/api/v1/complaints')
      .set('Authorization', 'Bearer engMdu');
    expect(list.status).toBe(200);
    expect(list.body.data.items.every((i: { districtCode: string }) => i.districtCode === 'TN-MDU')).toBe(true);
  });

  it('runs complete citizen-to-closure lifecycle with audit trail and sanitized public tracking', async () => {
    const { app, auditEvents } = makeTestHarness();

    // 1. Citizen submits complaint via public endpoint
    const submitRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-CHE',
      location: 'Luz Church Road, Mylapore',
      description: 'Clean water leaking continuously from junction valve chamber.',
    });
    expect(submitRes.status).toBe(201);
    const ref = submitRes.body.data.referenceNumber as string;

    // 2. Invalid jump directly from SUBMITTED -> RESOLVED blocked (409)
    const invalidJump = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer engChe')
      .send({ targetStatus: 'RESOLVED', expectedVersion: 1 });
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.error.code).toBe('INVALID_TRANSITION');

    // 3. GOV_ADMIN moves SUBMITTED -> UNDER_REVIEW -> ACCEPTED
    const reviewRes = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer gov')
      .send({
        targetStatus: 'UNDER_REVIEW',
        internalRemarks: 'PRIVATE_GOV_INTAKE_NOTE',
        expectedVersion: 1,
      });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('UNDER_REVIEW');

    // Stale version rejected (409 VERSION_CONFLICT)
    const staleRes = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer gov')
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 1 });
    expect(staleRes.status).toBe(409);
    expect(staleRes.body.error.code).toBe('VERSION_CONFLICT');

    const acceptRes = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer gov')
      .send({ targetStatus: 'ACCEPTED', expectedVersion: 2 });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('ACCEPTED');

    // 4. FIELD_OFFICER cannot assign (403)
    const fieldAssignDenied = await request(app)
      .post(`/api/v1/complaints/${ref}/assign`)
      .set('Authorization', 'Bearer fieldChe')
      .send({ departmentCode: 'CMWSSB_ZONE_5', priority: 'HIGH', expectedVersion: 3 });
    expect(fieldAssignDenied.status).toBe(403);

    // 5. ENGINEER assigns and reassigns
    const assignRes = await request(app)
      .post(`/api/v1/complaints/${ref}/assign`)
      .set('Authorization', 'Bearer engChe')
      .send({
        departmentCode: 'CMWSSB_ZONE_5',
        assignedOfficerName: 'INTERNAL_OFFICER_NAME',
        priority: 'HIGH',
        assignmentNote: 'INTERNAL_ASSIGNMENT_INSTRUCTION',
        expectedVersion: 3,
      });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe('ASSIGNED');

    const reassignRes = await request(app)
      .post(`/api/v1/complaints/${ref}/assign`)
      .set('Authorization', 'Bearer engChe')
      .send({
        departmentCode: 'TWAD_FIELD_RESP',
        assignedOfficerName: 'INTERNAL_REASSIGNED_OFFICER',
        priority: 'CRITICAL',
        assignmentNote: 'Escalated to regional rapid response',
        expectedVersion: 4,
      });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.data.assignments).toHaveLength(2);
    expect(reassignRes.body.data.assignments[0].isReassignment).toBe(true);

    // 6. FIELD_OFFICER records field investigation
    const invRes = await request(app)
      .post(`/api/v1/complaints/${ref}/investigations`)
      .set('Authorization', 'Bearer fieldChe')
      .send({
        inspectionDate: '2026-12-21',
        findings: 'Flange joint gasket burst under peak morning line pressure.',
        problemVerified: true,
        infrastructureCondition: 'POOR',
        recommendedAction: 'Replace flange gasket and bolts.',
        officerRemarks: 'INTERNAL_SITE_REMARK',
        expectedVersion: 5,
      });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.status).toBe('INVESTIGATION_IN_PROGRESS');

    // 7. Cannot mark RESOLVED without a verified corrective action
    const prematurelyResolve = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer engChe')
      .send({ targetStatus: 'RESOLVED', expectedVersion: 6 });
    expect(prematurelyResolve.status).toBe(409);
    expect(prematurelyResolve.body.error.code).toBe('RESOLUTION_PRECONDITION_FAILED');

    // 8. FIELD_OFFICER records corrective action
    const actRes = await request(app)
      .post(`/api/v1/complaints/${ref}/corrective-actions`)
      .set('Authorization', 'Bearer fieldChe')
      .send({
        actionDescription: 'Replaced flange gasket and pressure tested chamber.',
        startDate: '2026-12-21',
        completionDate: '2026-12-21',
        workStatus: 'COMPLETED',
        remarks: 'INTERNAL_REPAIR_REMARK',
        expectedVersion: 6,
      });
    expect(actRes.status).toBe(201);
    expect(actRes.body.data.status).toBe('ACTION_REQUIRED');
    const actionId = actRes.body.data.correctiveActions[0].id as string;

    // 9. Separation of duties: FIELD_OFFICER cannot verify own work (403)
    const selfVerifyDenied = await request(app)
      .post(`/api/v1/complaints/${ref}/corrective-actions/${actionId}/verify`)
      .set('Authorization', 'Bearer fieldChe')
      .send({ outcome: 'VERIFIED', verificationNotes: 'Self approval attempt', expectedVersion: 7 });
    expect(selfVerifyDenied.status).toBe(403);

    // Also test engineer self-verification blocked
    const engActRes = await request(app)
      .post(`/api/v1/complaints/${ref}/corrective-actions`)
      .set('Authorization', 'Bearer engChe')
      .send({
        actionDescription: 'Secondary valve seal tightening check.',
        startDate: '2026-12-21',
        workStatus: 'COMPLETED',
        expectedVersion: 7,
      });
    const engActionId = engActRes.body.data.correctiveActions[0].id as string;
    const engSelfVerify = await request(app)
      .post(`/api/v1/complaints/${ref}/corrective-actions/${engActionId}/verify`)
      .set('Authorization', 'Bearer engChe')
      .send({ outcome: 'VERIFIED', verificationNotes: 'Trying to self-verify', expectedVersion: 8 });
    expect(engSelfVerify.status).toBe(403);
    expect(engSelfVerify.body.error.code).toBe('SELF_VERIFICATION_FORBIDDEN');

    // 10. ENGINEER independently verifies FIELD_OFFICER's corrective action
    const verifyRes = await request(app)
      .post(`/api/v1/complaints/${ref}/corrective-actions/${actionId}/verify`)
      .set('Authorization', 'Bearer engChe')
      .send({
        outcome: 'VERIFIED',
        verificationNotes: 'Post-repair pressure test passed with zero seepage.',
        expectedVersion: 8,
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.hasVerifiedCorrectiveAction).toBe(true);

    // 11. ENGINEER resolves, GOV_ADMIN closure requires reason (400 if missing)
    const resolveRes = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer engChe')
      .send({ targetStatus: 'RESOLVED', expectedVersion: 9 });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('RESOLVED');

    const closeWithoutReason = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer gov')
      .send({ targetStatus: 'CLOSED', expectedVersion: 10 });
    expect(closeWithoutReason.status).toBe(400);
    expect(closeWithoutReason.body.error.code).toBe('REASON_REQUIRED');

    const closeRes = await request(app)
      .post(`/api/v1/complaints/${ref}/transition`)
      .set('Authorization', 'Bearer gov')
      .send({
        targetStatus: 'CLOSED',
        reason: 'Confirmed closure after 24-hour monitoring cycle.',
        expectedVersion: 10,
      });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe('CLOSED');

    // 12. Audit trail contains full lifecycle traceability
    const auditRes = await request(app)
      .get(`/api/v1/complaints/${ref}/audit`)
      .set('Authorization', 'Bearer gov');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(8);
    expect(auditEvents.some((e) => e.action === 'COMPLAINT_ASSIGNED' && e.resourceId === ref)).toBe(true);
    expect(auditEvents.some((e) => e.action === 'COMPLAINT_STATUS_CLOSED' && e.resourceId === ref)).toBe(true);

    // 13. Public citizen tracking shows clean milestones and ZERO internal data / officer PII
    const publicRes = await request(app).get(`/api/v1/public/complaints/${ref}`);
    expect(publicRes.status).toBe(200);
    const serialized = JSON.stringify(publicRes.body.data);
    expect(publicRes.body.data.status).toBe('CLOSED');
    expect(serialized).not.toContain('PRIVATE_GOV_INTAKE_NOTE');
    expect(serialized).not.toContain('INTERNAL_OFFICER_NAME');
    expect(serialized).not.toContain('INTERNAL_REASSIGNED_OFFICER');
    expect(serialized).not.toContain('INTERNAL_ASSIGNMENT_INSTRUCTION');
    expect(serialized).not.toContain('INTERNAL_SITE_REMARK');
    expect(serialized).not.toContain('INTERNAL_REPAIR_REMARK');
    expect(serialized).not.toContain('auditTrail');
    expect(serialized).not.toContain('u-eng-che');
    expect(serialized).not.toContain('u-field-che');
    const milestones = publicRes.body.data.updates.map((u: { milestoneKey: string }) => u.milestoneKey);
    expect(milestones).toContain('RECEIVED');
    expect(milestones).toContain('ASSIGNED_DEPT');
    expect(milestones).toContain('INVESTIGATION_STARTED');
    expect(milestones).toContain('ACTION_UNDERWAY');
    expect(milestones).toContain('RESOLUTION_SUBMITTED');
    expect(milestones).toContain('CLOSED');
  });

  it('requires a reason when rejecting a complaint', async () => {
    const { app } = makeTestHarness();
    const res = await request(app)
      .post('/api/v1/complaints/NG-TN-2026-1004/transition')
      .set('Authorization', 'Bearer gov')
      .send({ targetStatus: 'REJECTED', reason: 'no', expectedVersion: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('REASON_REQUIRED');
  });
});

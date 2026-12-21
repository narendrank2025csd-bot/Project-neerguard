import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import type { CommandCentreStore } from '../../server/db/repositories/command-centre.repository.ts';
import { AppError } from '../../server/middleware/error-handler.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { CommandCentreService } from '../../server/services/command-centre.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';

const CHENNAI_ID = '11111111-1111-4111-8111-111111111111';
const MADURAI_ID = '33333333-3333-4333-8333-333333333333';

interface MockSeedEntry {
  user: ProvisionedUserRecord;
  scopes: { districtIds: string[]; zoneIds: string[] };
}

function createMockUsers(): Record<string, MockSeedEntry> {
  const now = new Date();
  return {
    'gov-token': {
      user: {
        id: 'u-gov',
        firebaseUid: 'fb-gov',
        email: 'gov@tn.gov.in',
        fullName: 'Gov Admin',
        role: 'GOV_ADMIN',
        status: 'APPROVED',
        departmentId: 'dept-1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [CHENNAI_ID], zoneIds: [] },
    },
    'eng-token': {
      user: {
        id: 'u-eng',
        firebaseUid: 'fb-eng',
        email: 'eng@tn.gov.in',
        fullName: 'Zone Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'dept-1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [CHENNAI_ID], zoneIds: ['zone-1'] },
    },
    'field-token': {
      user: {
        id: 'u-field',
        firebaseUid: 'fb-field',
        email: 'field@tn.gov.in',
        fullName: 'Field Officer',
        role: 'FIELD_OFFICER',
        status: 'APPROVED',
        departmentId: 'dept-1',
        preferredLocale: 'ta',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [], zoneIds: ['zone-1'] },
    },
    'sys-token': {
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
    'pending-token': {
      user: {
        id: 'u-pending',
        firebaseUid: 'fb-pending',
        email: 'new@tn.gov.in',
        fullName: 'Pending Applicant',
        role: null,
        status: 'PENDING_APPROVAL',
        departmentId: null,
        preferredLocale: 'en',
        approvedAt: null,
        lastLoginAt: now,
      },
      scopes: { districtIds: [], zoneIds: [] },
    },
  };
}

function buildTestHarness(options?: { unconfiguredDb?: boolean }) {
  const entries = createMockUsers();
  const auditEvents: Record<string, unknown>[] = [];

  const tokenVerifier: TokenVerifier = {
    async verifyIdToken(token: string): Promise<VerifiedIdentity> {
      const entry = entries[token];
      if (!entry) {
        throw new AppError(401, 'TOKEN_INVALID', 'Invalid token');
      }
      return {
        firebaseUid: entry.user.firebaseUid,
        email: entry.user.email,
        emailVerified: true,
        fullName: entry.user.fullName,
        authTimeSeconds: 1000,
        issuedAtSeconds: 1000,
      };
    },
  };

  const provisioner: UserProvisioner = {
    async findByFirebaseUid(uid) {
      return Object.values(entries).find((e) => e.user.firebaseUid === uid)?.user ?? null;
    },
    async syncOnSession() {
      throw new Error('Not used in command-centre read tests');
    },
    async getScopes(userId) {
      return (
        Object.values(entries).find((e) => e.user.id === userId)?.scopes ?? {
          districtIds: [],
          zoneIds: [],
        }
      );
    },
  };

  const authService = createAuthenticationService(provisioner);

  const auditRecorder: SecurityAuditRecorder = {
    async record(event) {
      auditEvents.push(event as unknown as Record<string, unknown>);
    },
  };

  const store: CommandCentreStore = {
    async listAuthorizedDistricts() {
      return [
        {
          id: CHENNAI_ID,
          code: 'TN-CHN',
          nameEn: 'Chennai',
          nameTa: 'சென்னை',
          dataOrigin: 'SYNTHETIC_DEMO',
        },
      ];
    },
    async loadDataset() {
      return {
        districts: [
          {
            id: CHENNAI_ID,
            code: 'TN-CHN',
            nameEn: 'Chennai',
            nameTa: 'சென்னை',
            dataOrigin: 'SYNTHETIC_DEMO',
          },
        ],
        zones: [{ id: 'zone-chn-1', districtId: CHENNAI_ID }],
        snapshots: [
          {
            zoneId: 'zone-chn-1',
            districtId: CHENNAI_ID,
            periodStart: '2026-01-01',
            periodEnd: '2026-01-31',
            sivInflowKl: 10000,
            sivExportKl: 0,
            systemInputVolumeKl: 10000,
            billedAuthorisedKl: 6800,
            unbilledAuthorisedKl: 200,
            authorisedConsumptionKl: 7000,
            nrwKl: 3200,
            ufwKl: 3000,
            apparentLossesEstKl: 600,
            estimatedResidualRealLossKl: 2400,
            uncertaintyMarginKl: 250,
            dataCompletenessPct: 95,
            confidenceScore: 86,
            dataOrigin: 'SYNTHETIC_DEMO',
          },
        ],
        anomalies: [],
        inspections: [],
      };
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
    authService,
    auditRecorder,
    ...(options?.unconfiguredDb ? {} : { commandCentreService: new CommandCentreService(store) }),
  });

  return { app, auditEvents };
}

describe('/api/v1/command-centre RBAC & jurisdiction isolation', () => {
  it('returns 401 when unauthenticated', async () => {
    const { app } = buildTestHarness();
    const res = await request(app).get('/api/v1/command-centre/overview');
    expect(res.status).toBe(401);
  });

  it('returns 403 for PENDING_APPROVAL user', async () => {
    const { app } = buildTestHarness();
    const res = await request(app)
      .get('/api/v1/command-centre/overview')
      .set('Authorization', 'Bearer pending-token');
    expect(res.status).toBe(403);
  });

  it('returns 403 for SYSTEM_ADMIN, ENGINEER, and FIELD_OFFICER roles', async () => {
    const { app } = buildTestHarness();
    for (const token of ['sys-token', 'eng-token', 'field-token']) {
      const res = await request(app)
        .get('/api/v1/command-centre/overview')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status, token).toBe(403);
    }
  });

  it('allows GOV_ADMIN within authorized district scope and returns structured provenance envelope', async () => {
    const { app } = buildTestHarness();
    const res = await request(app)
      .get(`/api/v1/command-centre/overview?districtId=${CHENNAI_ID}&startDate=2026-01-01&endDate=2026-01-31`)
      .set('Authorization', 'Bearer gov-token');

    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.waterBalance.isMeasuredLeakage).toBe(false);
    expect(res.body.data.waterBalance.sivKl).toBe(10000);
    expect(res.body.data.waterBalance.nrwKl).toBe(3200);
    expect(res.body.data.waterBalance.ufwKl).toBe(3000);
    expect(res.body.data.waterBalance.estimatedResidualRealLossKl).toBe(2400);
  });

  it('denies GOV_ADMIN requesting an out-of-scope district and records audit event', async () => {
    const { app, auditEvents } = buildTestHarness();
    const res = await request(app)
      .get(`/api/v1/command-centre/overview?districtId=${MADURAI_ID}`)
      .set('Authorization', 'Bearer gov-token');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('DISTRICT_ACCESS_DENIED');
    expect(auditEvents.some((e) => e.action === 'COMMAND_CENTRE_DISTRICT_DENIED')).toBe(true);
  });

  it('returns 400 on inverted date range query parameters', async () => {
    const { app } = buildTestHarness();
    const res = await request(app)
      .get('/api/v1/command-centre/overview?startDate=2026-02-01&endDate=2026-01-01')
      .set('Authorization', 'Bearer gov-token');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns honest 503 DATABASE_NOT_CONFIGURED when PostgreSQL is unset', async () => {
    const { app } = buildTestHarness({ unconfiguredDb: true });
    const res = await request(app)
      .get('/api/v1/command-centre/overview')
      .set('Authorization', 'Bearer gov-token');

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
  });

  it('returns 400 on impossible calendar dates such as 2026-02-31', async () => {
    const { app } = buildTestHarness();
    const res = await request(app)
      .get('/api/v1/command-centre/overview?startDate=2026-02-31')
      .set('Authorization', 'Bearer gov-token');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('enforces RBAC on /api/v1/command-centre/districts endpoint', async () => {
    const { app } = buildTestHarness();

    expect((await request(app).get('/api/v1/command-centre/districts')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/command-centre/districts')
          .set('Authorization', 'Bearer sys-token')
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/command-centre/districts')
          .set('Authorization', 'Bearer eng-token')
      ).status,
    ).toBe(403);

    const allowed = await request(app)
      .get('/api/v1/command-centre/districts')
      .set('Authorization', 'Bearer gov-token');
    expect(allowed.status).toBe(200);
    expect(allowed.body.data).toHaveLength(1);
    expect(allowed.body.data[0].id).toBe(CHENNAI_ID);
  });

  it('blocks direct repository loadDataset calls for out-of-scope districts (defense in depth)', async () => {
    const { createDatabaseCommandCentreStore } = await import(
      '../../server/db/repositories/command-centre.repository.ts'
    );
    const repo = createDatabaseCommandCentreStore(() => {
      throw new Error('Database must not be queried for unauthorized district');
    });

    await expect(
      repo.loadDataset(
        { districtIds: [CHENNAI_ID], zoneIds: [], hasStatewideRead: false },
        { districtId: MADURAI_ID },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'DISTRICT_ACCESS_DENIED' });
  });
});

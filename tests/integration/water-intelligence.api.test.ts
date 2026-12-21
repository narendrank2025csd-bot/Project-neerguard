import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import type {
  WaterIntelligenceDataset,
  WaterIntelligenceStore,
} from '../../server/db/repositories/water-intelligence.repository.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';
import { WaterIntelligenceService } from '../../server/services/water-intelligence.service.ts';

const DISTRICT_CHE = '11111111-1111-4111-8111-111111111111';
const DISTRICT_MDU = '33333333-3333-4333-8333-333333333333';
const ZONE_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeMockUsers(): Record<string, { user: ProvisionedUserRecord; scopes: { districtIds: string[]; zoneIds: string[] } }> {
  const now = new Date();
  return {
    gov: {
      user: { id: 'u-gov', firebaseUid: 'fb-gov', email: 'gov@tn.gov.in', fullName: 'Gov', role: 'GOV_ADMIN', status: 'APPROVED', departmentId: 'd1', preferredLocale: 'en', approvedAt: now, lastLoginAt: now },
      scopes: { districtIds: [DISTRICT_CHE], zoneIds: [] },
    },
    eng: {
      user: { id: 'u-eng', firebaseUid: 'fb-eng', email: 'eng@tn.gov.in', fullName: 'Eng', role: 'ENGINEER', status: 'APPROVED', departmentId: 'd1', preferredLocale: 'en', approvedAt: now, lastLoginAt: now },
      scopes: { districtIds: [DISTRICT_CHE], zoneIds: [ZONE_1] },
    },
    field: {
      user: { id: 'u-field', firebaseUid: 'fb-field', email: 'field@tn.gov.in', fullName: 'Field', role: 'FIELD_OFFICER', status: 'APPROVED', departmentId: 'd1', preferredLocale: 'ta', approvedAt: now, lastLoginAt: now },
      scopes: { districtIds: [], zoneIds: [ZONE_1] },
    },
    sys: {
      user: { id: 'u-sys', firebaseUid: 'fb-sys', email: 'sys@tn.gov.in', fullName: 'Sys', role: 'SYSTEM_ADMIN', status: 'APPROVED', departmentId: null, preferredLocale: 'en', approvedAt: now, lastLoginAt: now },
      scopes: { districtIds: [], zoneIds: [] },
    },
  };
}

function makeTestApp() {
  const users = makeMockUsers();
  const auditEvents: unknown[] = [];

  const tokenVerifier: TokenVerifier = {
    async verifyIdToken(idToken: string): Promise<VerifiedIdentity> {
      const entry = users[idToken];
      if (!entry) throw new Error('invalid');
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
    async findByFirebaseUid(firebaseUid) {
      return Object.values(users).find((u) => u.user.firebaseUid === firebaseUid)?.user ?? null;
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
      auditEvents.push(entry);
    },
  };
  const dataset: WaterIntelligenceDataset = {
    zones: [
      {
        id: ZONE_1,
        code: 'DMA-CHE-01',
        nameEn: 'Royapuram North',
        nameTa: 'ராயபுரம் வடக்கு',
        districtId: DISTRICT_CHE,
        districtCode: 'TN-CHE',
        districtNameEn: 'Chennai',
        districtNameTa: 'சென்னை',
        estimatedConnections: 6400,
        meteredConnections: 5200,
        estimatedPopulation: 34500,
        targetSupplyMld: 5.2,
      },
    ],
    snapshots: [
      {
        id: 'snap-1',
        zoneId: ZONE_1,
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        calculationVersion: 'IWA-TS-1.0.0',
        sivInflowKl: 156000,
        sivExportKl: 12000,
        systemInputVolumeKl: 144000,
        billedAuthorisedKl: 92500,
        unbilledAuthorisedKl: 5500,
        authorisedConsumptionKl: 98000,
        nrwKl: 51500,
        ufwKl: 46000,
        apparentLossesEstKl: 4750,
        estimatedResidualRealLossKl: 41250,
        uncertaintyMarginKl: 4200,
        dataCompletenessPct: 95,
        confidenceScore: 82,
        dominantHypothesis: 'PHYSICAL_LEAKAGE',
        diagnosticFlags: [],
        dataOrigin: 'SYNTHETIC_DEMO',
        computedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ],
    consumptionRecords: [],
    meters: [],
    schedules: [],
    readings: [],
    persistedAnomalies: [],
  };

  const store: WaterIntelligenceStore = {
    async loadDataset() {
      return dataset;
    },
    async recomputeBalances({ input }) {
      return input.zoneIds.map((id) => ({
        zoneId: id,
        zoneCode: 'DMA-CHE-01',
        status: 'RECOMPUTED' as const,
        snapshotId: 'snap-1',
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        calculationVersion: 'IWA-TS-1.0.0',
        diagnosticFlags: [],
        message: 'ok',
      }));
    },
  };

  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    APP_URL: 'http://localhost:3000',
  });
  const app = createApiApp(env, {
    tokenVerifier,
    authService: createAuthenticationService(provisioner),
    waterIntelligenceService: new WaterIntelligenceService(store),
    auditRecorder,
  });

  return { app, auditEvents };
}

describe('/api/v1/water-intelligence RBAC & contracts', () => {
  it('enforces 401 for unauthenticated requests', async () => {
    const { app } = makeTestApp();
    const res = await request(app).get('/api/v1/water-intelligence/overview');
    expect(res.status).toBe(401);
  });

  it('allows GOV_ADMIN read-only access (200) and blocks recompute (403)', async () => {
    const { app } = makeTestApp();
    const getRes = await request(app)
      .get('/api/v1/water-intelligence/overview')
      .set('Authorization', 'Bearer gov');
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.nrw.isMeasuredLeakage).toBe(false);

    const postRes = await request(app)
      .post('/api/v1/water-intelligence/recompute')
      .set('Authorization', 'Bearer gov')
      .send({ zoneIds: [ZONE_1], periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    expect(postRes.status).toBe(403);
  });

  it('denies FIELD_OFFICER and SYSTEM_ADMIN access to Water Intelligence (403)', async () => {
    const { app } = makeTestApp();
    const fieldRes = await request(app)
      .get('/api/v1/water-intelligence/distribution')
      .set('Authorization', 'Bearer field');
    const sysRes = await request(app)
      .get('/api/v1/water-intelligence/nrw')
      .set('Authorization', 'Bearer sys');
    expect(fieldRes.status).toBe(403);
    expect(sysRes.status).toBe(403);
  });

  it('allows ENGINEER read & recompute inside scope and rejects unauthorized district (403) and invalid body (400)', async () => {
    const { app } = makeTestApp();
    const recomputeOk = await request(app)
      .post('/api/v1/water-intelligence/recompute')
      .set('Authorization', 'Bearer eng')
      .send({ zoneIds: [ZONE_1], periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    expect(recomputeOk.status).toBe(200);
    expect(recomputeOk.body.data.outcomes[0].status).toBe('RECOMPUTED');

    const badDate = await request(app)
      .post('/api/v1/water-intelligence/recompute')
      .set('Authorization', 'Bearer eng')
      .send({ zoneIds: [ZONE_1], periodStart: '2026-11-30', periodEnd: '2026-11-01' });
    expect(badDate.status).toBe(400);

    const idorDistrict = await request(app)
      .get(`/api/v1/water-intelligence/overview?districtId=${DISTRICT_MDU}`)
      .set('Authorization', 'Bearer eng');
    expect(idorDistrict.status).toBe(403);

    const badVersion = await request(app)
      .get('/api/v1/water-intelligence/overview?calculationVersion=UNKNOWN-9.9')
      .set('Authorization', 'Bearer eng');
    expect(badVersion.status).toBe(400);

    const oversizedRange = await request(app)
      .post('/api/v1/water-intelligence/recompute')
      .set('Authorization', 'Bearer eng')
      .send({ zoneIds: [ZONE_1], periodStart: '2024-01-01', periodEnd: '2026-12-31' });
    expect(oversizedRange.status).toBe(400);

    const { app: auditApp, auditEvents } = makeTestApp();
    const anomalyDenied = await request(auditApp)
      .get(`/api/v1/water-intelligence/anomalies?districtId=${DISTRICT_MDU}`)
      .set('Authorization', 'Bearer eng');
    expect(anomalyDenied.status).toBe(403);
    expect(
      auditEvents.some(
        (e) =>
          typeof e === 'object' &&
          e !== null &&
          (e as { action?: string }).action === 'WATER_INTELLIGENCE_DISTRICT_DENIED',
      ),
    ).toBe(true);
  });

  it('returns 503 DATABASE_NOT_CONFIGURED when database is unconfigured', async () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      PORT: '3000',
      APP_URL: 'http://localhost:3000',
      SQL_HOST: '',
      SQL_DB_NAME: '',
      SQL_USER: '',
    });
    const users = makeMockUsers();
    const app = createApiApp(env, {
      tokenVerifier: {
        async verifyIdToken() {
          const nowSec = Math.floor(Date.now() / 1000);
          return {
            firebaseUid: users.gov.user.firebaseUid,
            email: users.gov.user.email,
            emailVerified: true,
            fullName: users.gov.user.fullName,
            authTimeSeconds: nowSec,
            issuedAtSeconds: nowSec,
          };
        },
      },
      authService: createAuthenticationService({
        async findByFirebaseUid() {
          return users.gov.user;
        },
        async syncOnSession() {
          return users.gov.user;
        },
        async getScopes() {
          return users.gov.scopes;
        },
      }),
    });
    const res = await request(app)
      .get('/api/v1/water-intelligence/overview')
      .set('Authorization', 'Bearer gov');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
  });
});

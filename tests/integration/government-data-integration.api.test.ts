import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import { SEED_DISTRICTS } from '../../server/db/seed/districts.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { DataImportsService } from '../../server/services/data-imports.service.ts';
import { InfrastructureIntelligenceService } from '../../server/services/infrastructure-intelligence.service.ts';
import { NwdpCkanService } from '../../server/services/nwdp-ckan.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';

const DIST_CHE = SEED_DISTRICTS.find((d) => d.code === 'TN-CHE')!.id;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeMockNwdpService(): NwdpCkanService {
  return new NwdpCkanService(async (input) => {
    const urlStr = input.toString();
    if (urlStr.includes('/package_search')) {
      return jsonResponse({
        success: true,
        result: {
          count: 1,
          results: [
            {
              id: 'river-discharge-pkg',
              name: 'river-discharge-manual-dailly-tamil-nadu-surface-water-groundwater-department',
              title: 'River Discharge Manual Daily (Tamil Nadu)',
              organization: { title: 'Tamil Nadu SW GW' },
              license_title: 'Other (Open)',
              metadata_modified: '2025-05-01T00:00:00Z',
              resources: [{ id: '79c5b4a5-d20c-486e-a249-9d9227648976', format: 'CSV', datastore_active: true }],
            },
          ],
        },
      });
    }
    if (urlStr.includes('/package_show')) {
      return jsonResponse({
        success: true,
        result: {
          id: 'river-discharge-pkg',
          name: 'river-discharge-manual-dailly-tamil-nadu-surface-water-groundwater-department',
          title: 'River Discharge Manual Daily (Tamil Nadu)',
          organization: { title: 'Tamil Nadu SW GW' },
          license_title: 'Other (Open)',
          resources: [{ id: '79c5b4a5-d20c-486e-a249-9d9227648976', name: 'Discharge CSV', format: 'CSV', datastore_active: true }],
        },
      });
    }
    return jsonResponse({
      success: true,
      result: {
        total: 20,
        records: [
          {
            _id: 101,
            Station: 'Chembarambakkam Outflow',
            Agency: 'Tamil Nadu SW GW',
            District: 'Chennai',
            Latitude: '13.012',
            Longitude: '80.061',
            'Data Acquisition Time': '10-03-2025 08:00',
            'Manual Daily River Water Discharge (m3/sec)': '14.2',
          },
          {
            _id: 102,
            Station: 'Adyar River Gauge',
            Agency: 'Tamil Nadu SW GW',
            District: 'Chennai',
            Latitude: '13.010',
            Longitude: '80.250',
            'Data Acquisition Time': '10-03-2025 08:00',
            'Manual Daily River Water Discharge (m3/sec)': '8.7',
          },
        ],
      },
    });
  });
}

function makeHarness(options?: { unconfiguredDb?: boolean }) {
  const now = new Date();
  const users: Record<
    string,
    { user: ProvisionedUserRecord; scopes: { districtIds: string[]; zoneIds: string[] } }
  > = {
    gov: {
      user: {
        id: 'u-gov',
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
      scopes: { districtIds: [DIST_CHE], zoneIds: [] },
    },
    eng: {
      user: {
        id: 'u-eng',
        firebaseUid: 'fb-eng',
        email: 'eng@tn.gov.in',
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
    field: {
      user: {
        id: 'u-field',
        firebaseUid: 'fb-field',
        email: 'field@tn.gov.in',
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

  const auditEvents: Array<{ action: string; resourceId?: string | null; outcome: string }> = [];
  const infrastructureService = new InfrastructureIntelligenceService();
  const dataImportsService = new DataImportsService(infrastructureService);
  const nwdpService = makeMockNwdpService();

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
    async record(event) {
      auditEvents.push({
        action: event.action,
        resourceId: event.resourceId ?? null,
        outcome: event.outcome,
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
    auditRecorder,
    nwdpService,
    ...(options?.unconfiguredDb
      ? {}
      : {
          infrastructureService,
          dataImportsService,
        }),
  });

  return { app, auditEvents, infrastructureService };
}

describe('Phase 6 — Official Government Water Data Integration API', () => {
  it('exposes public provider catalog and verified NWDP Tamil Nadu dataset list honestly', async () => {
    const { app } = makeHarness({ unconfiguredDb: true });

    const providersRes = await request(app).get('/api/v1/public/data-providers').expect(200);
    expect(providersRes.body.data.governmentDatabaseConnected).toBe(false);
    expect(providersRes.body.data.activeOpenDataProviders).toBe(2);

    const catalogRes = await request(app)
      .get('/api/v1/public/data-providers/nwdp-catalog')
      .expect(200);
    expect(catalogRes.body.data.datasets).toHaveLength(6);
    expect(catalogRes.body.data.portalOrigin).toBe('https://nwdp.nwic.gov.in');
  });

  it('enforces auth and RBAC across /api/v1/data-imports/gov-sources endpoints', async () => {
    const { app } = makeHarness();

    await request(app).get('/api/v1/data-imports/gov-sources').expect(401);
    await request(app).get('/api/v1/data-imports/gov-sources/nwdp/discover').expect(401);
    await request(app)
      .get('/api/v1/data-imports/gov-sources/nwdp/preview?datasetKey=tn-river-discharge-manual-daily')
      .expect(401);
    await request(app)
      .post('/api/v1/data-imports/gov-sources/nwdp/stage')
      .send({ datasetKey: 'tn-river-discharge-manual-daily', limit: 2 })
      .expect(401);

    for (const token of ['sys', 'field']) {
      await request(app)
        .get('/api/v1/data-imports/gov-sources')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await request(app)
        .post('/api/v1/data-imports/gov-sources/nwdp/stage')
        .set('Authorization', `Bearer ${token}`)
        .send({ datasetKey: 'tn-river-discharge-manual-daily', limit: 2 })
        .expect(403);
    }

    const sourcesRes = await request(app)
      .get('/api/v1/data-imports/gov-sources')
      .set('Authorization', 'Bearer eng')
      .expect(200);
    expect(sourcesRes.body.data.verifiedNwdpCatalog).toHaveLength(6);
    expect(sourcesRes.body.data.providers).toHaveLength(7);

    await request(app)
      .get('/api/v1/data-imports/gov-sources/nwdp/discover?q=Tamil+Nadu&rows=5')
      .set('Authorization', 'Bearer eng')
      .expect(200);

    await request(app)
      .get('/api/v1/data-imports/gov-sources/nwdp/datasets/river-discharge-manual-dailly-tamil-nadu-surface-water-groundwater-department')
      .set('Authorization', 'Bearer eng')
      .expect(200);

    await request(app)
      .get('/api/v1/data-imports/gov-sources/nwdp/preview?datasetKey=nonexistent-dataset')
      .set('Authorization', 'Bearer eng')
      .expect(404);
  });

  it('stages NWDP rows as IMPORTED_UNVERIFIED, enforces independent approval, and executes into PENDING_VERIFICATION/DRAFT', async () => {
    const { app, auditEvents, infrastructureService } = makeHarness();

    // Register matching river stations via API so observations attach cleanly on execute
    for (const st of [
      {
        assetRef: 'NWDP-RD-CHEMBARAMBAKKAM-OUTFLOW',
        nameEn: 'Chembarambakkam Outflow Station',
        nameTa: 'செம்பரம்பாக்கம் நிலையம்',
        lat: 13.012,
        lng: 80.061,
      },
      {
        assetRef: 'NWDP-RD-ADYAR-RIVER-GAUGE',
        nameEn: 'Adyar River Gauge Station',
        nameTa: 'அடையாறு அளவீட்டு நிலையம்',
        lat: 13.01,
        lng: 80.25,
      },
    ]) {
      await request(app)
        .post('/api/v1/infrastructure/assets')
        .set('Authorization', 'Bearer eng')
        .send({
          ...st,
          category: 'RIVER_STATION',
          districtCode: 'TN-CHE',
          adminJurisdiction: 'TN WRD',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'UP_TO_DATE',
          dataSource: 'IMPORTED_UNVERIFIED',
        })
        .expect(201);
    }

    const previewRes = await request(app)
      .get('/api/v1/data-imports/gov-sources/nwdp/preview?datasetKey=tn-river-discharge-manual-daily&limit=2')
      .set('Authorization', 'Bearer eng')
      .expect(200);
    expect(previewRes.body.data.validCount).toBe(2);
    expect(previewRes.body.data.rows[0].dataOrigin).toBe('IMPORTED_UNVERIFIED');

    const stageRes = await request(app)
      .post('/api/v1/data-imports/gov-sources/nwdp/stage')
      .set('Authorization', 'Bearer eng')
      .send({
        datasetKey: 'tn-river-discharge-manual-daily',
        limit: 2,
        notes: 'Phase 6 API staging test',
      })
      .expect(201);

    const batch = stageRes.body.data.batch;
    expect(batch.datasetCategory).toBe('WATER_RESOURCE_OBSERVATIONS');
    expect(batch.sourceClassification).toBe('IMPORTED_UNVERIFIED');
    expect(batch.status).toBe('VALIDATED');
    expect(batch.validRows).toBe(2);
    expect(auditEvents.some((e) => e.action === 'GOV_SOURCE_NWDP_STAGED')).toBe(true);

    // Submit for approval
    const submitRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/submit`)
      .set('Authorization', 'Bearer eng')
      .send({ expectedVersion: batch.rowVersion })
      .expect(200);
    expect(submitRes.body.data.status).toBe('PENDING_APPROVAL');

    // Self-approval blocked
    await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/approve`)
      .set('Authorization', 'Bearer eng')
      .send({ expectedVersion: submitRes.body.data.rowVersion })
      .expect(403);

    // Independent GOV_ADMIN approves
    const approveRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/approve`)
      .set('Authorization', 'Bearer gov')
      .send({ expectedVersion: submitRes.body.data.rowVersion, notes: 'Approved for Stage B verification' })
      .expect(200);
    expect(approveRes.body.data.status).toBe('APPROVED');

    // Execute staged batch -> observations enter Phase 5 Stage B (never auto-published)
    const execRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/execute`)
      .set('Authorization', 'Bearer eng')
      .send({ expectedVersion: approveRes.body.data.rowVersion })
      .expect(200);
    expect(execRes.body.data.status).toBe('IMPORTED');

    const assetRes = await request(app)
      .get('/api/v1/infrastructure/assets/NWDP-RD-CHEMBARAMBAKKAM-OUTFLOW')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    const observations = assetRes.body.data.waterObservations ?? [];
    expect(observations.length).toBeGreaterThanOrEqual(1);
    expect(observations[0]?.verificationStatus).toBe('PENDING_VERIFICATION');
    expect(observations[0]?.publicationStatus).toBe('DRAFT');
  });

  it('preserves UNCONFIGURED_FAIL_CLOSED returning 503 DATABASE_NOT_CONFIGURED on stage when DB is unconfigured', async () => {
    const { app } = makeHarness({ unconfiguredDb: true });

    const res = await request(app)
      .post('/api/v1/data-imports/gov-sources/nwdp/stage')
      .set('Authorization', 'Bearer eng')
      .send({ datasetKey: 'tn-river-discharge-manual-daily', limit: 2 })
      .expect(503);
    expect(res.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
  });
});

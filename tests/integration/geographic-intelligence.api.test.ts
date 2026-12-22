import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import type { GeographicStore } from '../../server/db/repositories/geographic.repository.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { GeographicIntelligenceService } from '../../server/services/geographic-intelligence.service.ts';
import type { LeakageIntelligenceService } from '../../server/services/leakage-intelligence.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';
import type { WaterIntelligenceService } from '../../server/services/water-intelligence.service.ts';

const DISTRICT_CHE = '11111111-1111-4111-8111-111111111111';
const DISTRICT_MDU = '33333333-3333-4333-8333-333333333333';
const ZONE_CHE_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ZONE_MDU_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeApp() {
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
        fullName: 'Gov Admin',
        role: 'GOV_ADMIN',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [], zoneIds: [] },
    },
    eng: {
      user: {
        id: 'u-eng',
        firebaseUid: 'fb-eng',
        email: 'eng@tn.gov.in',
        fullName: 'Engineer CHE',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DISTRICT_CHE], zoneIds: [ZONE_CHE_1] },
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
      scopes: { districtIds: [], zoneIds: [ZONE_CHE_1] },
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
    multiEng: {
      user: {
        id: 'u-multi',
        firebaseUid: 'fb-multi',
        email: 'multi@tn.gov.in',
        fullName: 'Multi District Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DISTRICT_CHE, DISTRICT_MDU], zoneIds: [] },
    },
    unassignedEng: {
      user: {
        id: 'u-unassigned',
        firebaseUid: 'fb-unassigned',
        email: 'unassigned@tn.gov.in',
        fullName: 'Unassigned Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [], zoneIds: [] },
    },
  };

  const auditEvents: Array<{ action: string; resourceId?: string | null; outcome: string }> = [];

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

  const store: GeographicStore = {
    isConfigured: true,
    async detectSpatialEngine() {
      return {
        mode: 'FALLBACK_GEOJSON',
        postgisInstalled: false,
        postgisVersion: null,
        srid: 4326,
      };
    },
    async countZonesByDistrict() {
      return new Map();
    },
    async aggregateOverview() {
      return {
        districts: 1,
        zones: 0,
        pipelines: 0,
        assets: 0,
        meters: 0,
        missingDistrictBoundaries: 1,
        missingZoneBoundaries: 0,
        missingPipelineGeometries: 0,
        missingPostgisGeomCount: 0,
        hasSchematicBoundaries: false,
        bounds: { minLng: 80.27, minLat: 13.08, maxLng: 80.27, maxLat: 13.08 },
        originsPresent: ['SYNTHETIC_DEMO'],
      };
    },
    async aggregateDataQuality() {
      const zero = {
        total: 0,
        missingGeometry: 0,
        outOfWgs84: 0,
        outOfTnBounds: 0,
        missingPostgisGeom: 0,
        originsPresent: [],
      };
      return {
        districts: { ...zero, total: 1, missingGeometry: 1, originsPresent: ['SYNTHETIC_DEMO'] },
        zones: zero,
        pipelines: zero,
        assets: zero,
        meters: zero,
      };
    },
    async loadDistricts() {
      return [
        {
          id: DISTRICT_CHE,
          code: 'TN-CHE',
          nameEn: 'Chennai',
          nameTa: 'சென்னை',
          primaryUtilityCode: 'CMWSSB',
          centerLat: 13.08,
          centerLng: 80.27,
          populationEst: 7000000,
          boundaryGeojson: null,
          hasPostgisGeom: false,
          dataOrigin: 'SYNTHETIC_DEMO',
        },
      ];
    },
    async loadZones() {
      return [];
    },
    async loadPipelines() {
      return [];
    },
    async loadAssets() {
      return [];
    },
    async loadMeters() {
      return [];
    },
  };

  const waterService = {
    async getDistribution() {
      return {
        periodStart: '2026-09-01',
        periodEnd: '2026-10-01',
        zones: [],
        provenance: {
          dataOrigin: 'SYNTHETIC_DEMO',
          measurementBasis: 'SYNTHETIC_MODEL',
          calculationBasis: 'DERIVED_BALANCE',
          qualityStatus: 'SIMULATED_DEMO',
          originsPresent: ['SYNTHETIC_DEMO'],
          hasSyntheticData: true,
          syntheticWarning: 'Illustrative demo data only.',
        },
      };
    },
    async getNrw() {
      return {
        periodStart: '2026-09-01',
        periodEnd: '2026-10-01',
        zones: [],
        provenance: {
          dataOrigin: 'SYNTHETIC_DEMO',
          measurementBasis: 'SYNTHETIC_MODEL',
          calculationBasis: 'DERIVED_BALANCE',
          qualityStatus: 'SIMULATED_DEMO',
          originsPresent: ['SYNTHETIC_DEMO'],
          hasSyntheticData: true,
          syntheticWarning: 'Illustrative demo data only.',
        },
      };
    },
  } as unknown as WaterIntelligenceService;

  const leakageService = {
    async getCases() {
      return {
        items: [],
        pagination: { total: 0, page: 1, pageSize: 100, totalPages: 0 },
      };
    },
  } as unknown as LeakageIntelligenceService;

  const geographicService = new GeographicIntelligenceService(store, waterService, leakageService);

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
    geographicService,
    resolveZoneParentDistrict: async (zoneId) =>
      zoneId === ZONE_CHE_1 ? DISTRICT_CHE : zoneId === ZONE_MDU_1 ? DISTRICT_MDU : undefined,
  });

  return { app, auditEvents };
}

const ENDPOINTS = [
  '/api/v1/geographic/overview',
  '/api/v1/geographic/districts',
  '/api/v1/geographic/zones',
  '/api/v1/geographic/infrastructure',
  '/api/v1/geographic/leakage-hotspots',
  '/api/v1/geographic/water-overlays',
  '/api/v1/geographic/data-quality',
];

describe('/api/v1/geographic RBAC, jurisdiction & strict validation', () => {
  it('allows GOV_ADMIN across all 7 read-only endpoints', async () => {
    const { app } = makeApp();
    for (const ep of ENDPOINTS) {
      const res = await request(app).get(ep).set('Authorization', 'Bearer gov');
      expect(res.status, ep).toBe(200);
      expect(res.body.data).toBeTruthy();
    }
  });

  it('allows ENGINEER inside assigned scope across all 7 read-only endpoints', async () => {
    const { app } = makeApp();
    for (const ep of ENDPOINTS) {
      const res = await request(app)
        .get(`${ep}?districtId=${DISTRICT_CHE}`)
        .set('Authorization', 'Bearer eng');
      expect(res.status, ep).toBe(200);
    }
  });

  it('denies FIELD_OFFICER and SYSTEM_ADMIN with 403 on all 7 endpoints', async () => {
    const { app } = makeApp();
    for (const ep of ENDPOINTS) {
      const fieldRes = await request(app).get(ep).set('Authorization', 'Bearer field');
      expect(fieldRes.status, `FIELD ${ep}`).toBe(403);

      const sysRes = await request(app).get(ep).set('Authorization', 'Bearer sys');
      expect(sysRes.status, `SYS ${ep}`).toBe(403);
    }
  });

  it('denies unauthorized districtId/zoneId with 403 and records GIS_ACCESS_DENIED audit event', async () => {
    const { app, auditEvents } = makeApp();

    const distRes = await request(app)
      .get(`/api/v1/geographic/zones?districtId=${DISTRICT_MDU}`)
      .set('Authorization', 'Bearer eng');
    expect(distRes.status).toBe(403);
    expect(distRes.body.error.code).toBe('DISTRICT_ACCESS_DENIED');

    const zoneRes = await request(app)
      .get(`/api/v1/geographic/infrastructure?zoneId=${ZONE_MDU_1}`)
      .set('Authorization', 'Bearer eng');
    expect(zoneRes.status).toBe(403);
    expect(zoneRes.body.error.code).toBe('ZONE_ACCESS_DENIED');

    const gisDenials = auditEvents.filter(
      (e) => e.action === 'GIS_ACCESS_DENIED' && e.outcome === 'DENY',
    );
    expect(gisDenials.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects malformed bbox and unknown query params with 400 VALIDATION_ERROR', async () => {
    const { app } = makeApp();

    const badBbox = await request(app)
      .get('/api/v1/geographic/zones?bbox=80,13,70,10')
      .set('Authorization', 'Bearer gov');
    expect(badBbox.status).toBe(400);
    expect(badBbox.body.error.code).toBe('VALIDATION_ERROR');

    const unknownParam = await request(app)
      .get('/api/v1/geographic/overview?unexpected=1')
      .set('Authorization', 'Bearer gov');
    expect(unknownParam.status).toBe(400);
    expect(unknownParam.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects mismatched districtId + zoneId with 403 JURISDICTION_MISMATCH (Issue 3)', async () => {
    const { app, auditEvents } = makeApp();
    const res = await request(app)
      .get(`/api/v1/geographic/zones?districtId=${DISTRICT_CHE}&zoneId=${ZONE_MDU_1}`)
      .set('Authorization', 'Bearer gov');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('JURISDICTION_MISMATCH');
    expect(
      auditEvents.some((e) => e.action === 'GIS_ACCESS_DENIED' && e.outcome === 'DENY'),
    ).toBe(true);
  });

  it('rejects approved ENGINEER with missing jurisdiction assignment with 403 JURISDICTION_NOT_ASSIGNED (Issue 3)', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/v1/geographic/overview')
      .set('Authorization', 'Bearer unassignedEng');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('JURISDICTION_NOT_ASSIGNED');
  });

  it('returns accurate default jurisdiction resolution from GET /api/v1/geographic/jurisdiction-context (Issue 3)', async () => {
    const { app } = makeApp();

    const govRes = await request(app)
      .get('/api/v1/geographic/jurisdiction-context')
      .set('Authorization', 'Bearer gov');
    expect(govRes.status).toBe(200);
    expect(govRes.body.data.status).toBe('RESOLVED');
    expect(govRes.body.data.mode).toBe('STATEWIDE');

    const engRes = await request(app)
      .get('/api/v1/geographic/jurisdiction-context')
      .set('Authorization', 'Bearer eng');
    expect(engRes.status).toBe(200);
    expect(engRes.body.data.status).toBe('RESOLVED');
    expect(engRes.body.data.mode).toBe('ASSIGNED_DISTRICT');
    expect(engRes.body.data.districtId).toBe(DISTRICT_CHE);

    const multiRes = await request(app)
      .get('/api/v1/geographic/jurisdiction-context')
      .set('Authorization', 'Bearer multiEng');
    expect(multiRes.status).toBe(200);
    expect(multiRes.body.data.status).toBe('AMBIGUOUS');
    expect(multiRes.body.data.mode).toBe('MULTI_DISTRICT');
    expect(multiRes.body.data.requiresExplicitSelection).toBe(true);

    const unassignedRes = await request(app)
      .get('/api/v1/geographic/jurisdiction-context')
      .set('Authorization', 'Bearer unassignedEng');
    expect(unassignedRes.status).toBe(200);
    expect(unassignedRes.body.data.status).toBe('MISSING');
    expect(unassignedRes.body.data.reason).toBe('NO_JURISDICTION_ASSIGNED');
  });
});

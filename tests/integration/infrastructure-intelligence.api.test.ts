import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import { SEED_DISTRICTS } from '../../server/db/seed/districts.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { InfrastructureIntelligenceService } from '../../server/services/infrastructure-intelligence.service.ts';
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
  const infrastructureService = new InfrastructureIntelligenceService();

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
    infrastructureService,
  });

  return { app, auditEvents };
}

describe('Stage 13 Water Infrastructure Intelligence API', () => {
  it('enforces authentication and RBAC across GOV_ADMIN, ENGINEER, FIELD_OFFICER, and SYSTEM_ADMIN', async () => {
    const { app } = makeTestHarness();

    await request(app).get('/api/v1/infrastructure/overview').expect(401);

    await request(app)
      .get('/api/v1/infrastructure/overview')
      .set('Authorization', 'Bearer sys')
      .expect(403);

    await request(app)
      .get('/api/v1/infrastructure/assets')
      .set('Authorization', 'Bearer fieldChe')
      .expect(403);

    const govRes = await request(app)
      .get('/api/v1/infrastructure/overview')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(govRes.body.data.hasSyntheticData).toBe(true);
    expect(govRes.body.data.totalAssets).toBeGreaterThan(0);

    // GOV_ADMIN is read-only for infrastructure asset creation
    await request(app)
      .post('/api/v1/infrastructure/assets')
      .set('Authorization', 'Bearer gov')
      .send({
        assetRef: 'TN-CHE-OHT-99',
        nameEn: 'Read Only Denial Tank',
        nameTa: 'சோதனை மேல்நிலை தொட்டி',
        category: 'STORAGE_TANK',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB Test',
      })
      .expect(403);
  });

  it('supports asset creation, unmapped assets, optimistic concurrency, status history, inspections, maintenance, and reservoir observations', async () => {
    const { app, auditEvents } = makeTestHarness();

    // Engineer creates a VERIFIED_IMPORT asset without coordinates (UNMAPPED)
    const createRes = await request(app)
      .post('/api/v1/infrastructure/assets')
      .set('Authorization', 'Bearer engChe')
      .send({
        assetRef: 'TN-CHE-OHT-77',
        nameEn: 'Adyar New Storage Tank',
        nameTa: 'அடையாறு புதிய தொட்டி',
        category: 'STORAGE_TANK',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB Zone 13',
        capacityValue: 1.5,
        capacityUnit: 'KL',
        dataSource: 'VERIFIED_IMPORT',
      })
      .expect(201);

    expect(createRes.body.data.coordinateStatus).toBe('UNMAPPED');
    expect(createRes.body.data.dataSource).toBe('VERIFIED_IMPORT');
    expect(createRes.body.data.rowVersion).toBe(1);

    // Cross-district engineer cannot read or mutate TN-CHE asset
    await request(app)
      .get('/api/v1/infrastructure/assets/TN-CHE-OHT-77')
      .set('Authorization', 'Bearer engMdu')
      .expect(403);

    // Status update increments version and appends immutable status history
    const statusRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-OHT-77/status')
      .set('Authorization', 'Bearer engChe')
      .send({
        operationalStatus: 'DEGRADED',
        conditionStatus: 'NEEDS_INSPECTION',
        maintenanceStatus: 'SCHEDULED',
        reason: 'Outlet valve seepage reported during routine patrol.',
        expectedVersion: 1,
      })
      .expect(200);
    expect(statusRes.body.data.rowVersion).toBe(2);
    expect(statusRes.body.data.statusHistory.length).toBeGreaterThanOrEqual(2);

    // Stale expectedVersion triggers 409 conflict
    await request(app)
      .patch('/api/v1/infrastructure/assets/TN-CHE-OHT-77')
      .set('Authorization', 'Bearer engChe')
      .send({
        adminJurisdiction: 'Stale Overwrite Attempt',
        expectedVersion: 1,
      })
      .expect(409);

    // FIELD_OFFICER can record an inspection on an asset in their district
    const inspRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-OHT-77/inspections')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        inspectionDate: '2026-12-20',
        conditionObserved: 'MAINTENANCE_REQUIRED',
        findings: 'Flange gasket on outlet header shows active drip leakage.',
        recommendedAction: 'Replace gasket and pressure test riser line.',
      })
      .expect(201);
    expect(inspRes.body.data.inspections).toHaveLength(1);

    // Record maintenance
    const maintRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-OHT-77/maintenance')
      .set('Authorization', 'Bearer engChe')
      .send({
        maintenanceType: 'CORRECTIVE',
        description: 'Scheduled flange gasket replacement.',
        maintenanceStatus: 'SCHEDULED',
        scheduledDate: '2026-12-22',
      })
      .expect(201);
    expect(maintRes.body.data.maintenanceRecords).toHaveLength(1);

    // Record reservoir observation on seeded reservoir TN-CHE-RES-01
    const resObs = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/reservoir-observations')
      .set('Authorization', 'Bearer engChe')
      .send({
        recordedAt: '2026-12-21T08:00:00.000Z',
        storedVolumeMcm: 65.4,
        waterLevelM: 21.8,
        dataQuality: 'PROVISIONAL',
        dataSource: 'VERIFIED_IMPORT',
      })
      .expect(201);
    expect(
      resObs.body.data.reservoirObservations.some(
        (o: { dataQuality: string }) => o.dataQuality === 'PROVISIONAL',
      ),
    ).toBe(true);

    expect(auditEvents.some((e) => e.action === 'INFRASTRUCTURE_ASSET_CREATED')).toBe(true);
    expect(auditEvents.some((e) => e.action === 'INFRASTRUCTURE_STATUS_CHANGED')).toBe(true);
  });

  it('supports complaint and leakage incident linking/unlinking and bounding box filtering', async () => {
    const { app } = makeTestHarness();

    // Link complaint
    const compLinkRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/links')
      .set('Authorization', 'Bearer engChe')
      .send({
        incidentType: 'COMPLAINT',
        incidentRef: 'NG-TN-2026-9999',
        note: 'Linked turbidity advisory report.',
      })
      .expect(201);
    const createdLink = compLinkRes.body.data.incidentLinks.find(
      (l: { incidentRef: string }) => l.incidentRef === 'NG-TN-2026-9999',
    );
    expect(createdLink).toBeTruthy();

    // Link leakage anomaly
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/links')
      .set('Authorization', 'Bearer engChe')
      .send({
        incidentType: 'LEAKAGE',
        incidentRef: 'ANM-CHE-TEST-01',
      })
      .expect(201);

    // Unlink complaint
    const unlinkRes = await request(app)
      .delete(`/api/v1/infrastructure/assets/TN-CHE-RES-01/links/${createdLink.id}`)
      .set('Authorization', 'Bearer engChe')
      .expect(200);
    expect(
      unlinkRes.body.data.incidentLinks.some(
        (l: { incidentRef: string }) => l.incidentRef === 'NG-TN-2026-9999',
      ),
    ).toBe(false);

    // Bbox filter around Chennai only returns mapped Chennai assets
    const mapRes = await request(app)
      .get('/api/v1/infrastructure/map-features?minLat=12.8&maxLat=13.3&minLng=79.9&maxLng=80.4')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(mapRes.body.data.length).toBeGreaterThan(0);
    expect(
      mapRes.body.data.every((f: { districtCode: string }) => f.districtCode === 'TN-CHE'),
    ).toBe(true);
  });
});

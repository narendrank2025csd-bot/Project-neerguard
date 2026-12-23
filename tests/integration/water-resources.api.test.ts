import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import { createUnconfiguredInfrastructureRepository } from '../../server/db/repositories/infrastructure-intelligence.repository.ts';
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
        id: 'u-gov-state',
        firebaseUid: 'fb-gov',
        email: 'gov@tn.gov.in',
        fullName: 'State Water Commissioner',
        role: 'GOV_ADMIN',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_CHE, DIST_CBE, DIST_MDU, 'TN-SLM'], zoneIds: [] },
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
      scopes: { districtIds: [DIST_CHE, DIST_CBE, DIST_MDU, 'TN-SLM'], zoneIds: [] },
    },
    engTwo: {
      user: {
        id: 'u-eng-two',
        firebaseUid: 'fb-eng-two',
        email: 'eng.two@tn.gov.in',
        fullName: 'Reviewing Engineer',
        role: 'ENGINEER',
        status: 'APPROVED',
        departmentId: 'd1',
        preferredLocale: 'en',
        approvedAt: now,
        lastLoginAt: now,
      },
      scopes: { districtIds: [DIST_CHE, DIST_CBE, DIST_MDU, 'TN-SLM'], zoneIds: [] },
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
      scopes: { districtIds: [DIST_CHE, DIST_CBE, DIST_MDU, 'TN-SLM'], zoneIds: [] },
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

function makeTestHarness(infrastructureService = new InfrastructureIntelligenceService()) {
  const users = makeUsers();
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

describe('Phase 5 — Water Resource Management & 3-Stage Workflow API', () => {
  it('supports all 5 water resource categories across Tamil Nadu districts and returns district completeness summary', async () => {
    const { app } = makeTestHarness();

    const resources = [
      {
        assetRef: 'TN-CHE-RES-501',
        nameEn: 'Chembarambakkam Tank Test',
        nameTa: 'செம்பரம்பாக்கம் சோதனை ஏரி',
        category: 'RESERVOIR',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'TN WRD Chennai Basin',
        capacityValue: 103.2,
        capacityUnit: 'MCM',
        dataSource: 'VERIFIED_IMPORT',
        sourceProvider: 'TN WRD',
        sourceReference: 'WRD-CH-501',
      },
      {
        assetRef: 'TN-CBE-LAK-502',
        nameEn: 'Ukkadam Lake Station',
        nameTa: 'உக்கடம் ஏரி நிலையம்',
        category: 'LAKE',
        districtCode: 'TN-CBE',
        adminJurisdiction: 'CCMC Lake Division',
        capacityValue: 4.5,
        capacityUnit: 'MCM',
        dataSource: 'MANUAL_ENTRY',
        sourceProvider: 'CCMC',
        sourceReference: 'CCMC-LAK-502',
      },
      {
        assetRef: 'TN-MDU-TNK-503',
        nameEn: 'Vandiyur Irrigation Tank',
        nameTa: 'வண்டியூர் பாசனக் கண்மாய்',
        category: 'TANK_POND',
        districtCode: 'TN-MDU',
        adminJurisdiction: 'MCMC Irrigation Wing',
        capacityValue: 3.1,
        capacityUnit: 'MCM',
        dataSource: 'MANUAL_ENTRY',
        sourceProvider: 'TN WRD Madurai',
        sourceReference: 'WRD-MDU-503',
      },
      {
        assetRef: 'TN-SLM-RIV-504',
        nameEn: 'Mettur Cauvery River Gauge',
        nameTa: 'மேட்டூர் காவிரி ஆற்று அளவீடு',
        category: 'RIVER_STATION',
        districtCode: 'TN-SLM',
        adminJurisdiction: 'CWC / TN WRD Cauvery',
        dataSource: 'VERIFIED_IMPORT',
        sourceProvider: 'NWDP / CWC',
        sourceReference: 'CWC-SLM-504',
      },
      {
        assetRef: 'TN-SLM-GW-505',
        nameEn: 'Attur Piezometer Borewell',
        nameTa: 'ஆத்தூர் நிலத்தடி நீர் கிணறு',
        category: 'GROUNDWATER_STATION',
        districtCode: 'TN-SLM',
        adminJurisdiction: 'SG&SWRDC Salem',
        dataSource: 'MANUAL_ENTRY',
        sourceProvider: 'SG&SWRDC',
        sourceReference: 'GW-SLM-505',
      },
    ];

    for (const payload of resources) {
      const res = await request(app)
        .post('/api/v1/infrastructure/assets')
        .set('Authorization', 'Bearer engChe')
        .send(payload)
        .expect(201);
      expect(res.body.data.category).toBe(payload.category);
      expect(res.body.data.verificationStatus).toBe('UNVERIFIED');
      expect(res.body.data.publicationStatus).toBe('DRAFT');
      expect(res.body.data.completeness.missingFields).toContain('COORDINATES');
    }

    const summaryRes = await request(app)
      .get('/api/v1/infrastructure/districts/summary')
      .set('Authorization', 'Bearer gov')
      .expect(200);

    expect(summaryRes.body.data).toHaveLength(38);
    const salem = summaryRes.body.data.find(
      (d: { districtCode: string }) => d.districtCode === 'TN-SLM',
    );
    expect(salem.totalResources).toBe(2);
    expect(salem.byCategory.RIVER_STATION).toBe(1);
    expect(salem.byCategory.GROUNDWATER_STATION).toBe(1);
    expect(salem.incompleteResources).toBe(2);

    // Search filter works
    const searchRes = await request(app)
      .get('/api/v1/infrastructure/districts/summary?search=salem')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].districtCode).toBe('TN-SLM');
  });

  it('denies SYSTEM_ADMIN across Phase 5 operational endpoints', async () => {
    const { app } = makeTestHarness();
    await request(app)
      .get('/api/v1/infrastructure/districts/summary')
      .set('Authorization', 'Bearer sys')
      .expect(403);
    await request(app)
      .get('/api/v1/infrastructure/verification-queue')
      .set('Authorization', 'Bearer sys')
      .expect(403);
    await request(app)
      .get('/api/v1/infrastructure/publication-overview')
      .set('Authorization', 'Bearer sys')
      .expect(403);
  });

  it('validates metric-unit compatibility, duplicate guard, correction lineage, and inactive resource rejection', async () => {
    const { app } = makeTestHarness();

    const created = await request(app)
      .post('/api/v1/infrastructure/assets')
      .set('Authorization', 'Bearer engChe')
      .send({
        assetRef: 'TN-SLM-GW-601',
        nameEn: 'Omalur Monitoring Borewell',
        nameTa: 'ஓமலூர் கண்காணிப்புக் கிணறு',
        category: 'GROUNDWATER_STATION',
        districtCode: 'TN-SLM',
        adminJurisdiction: 'SG&SWRDC Salem',
        dataSource: 'MANUAL_ENTRY',
      })
      .expect(201);

    // Incompatible unit rejected (400)
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'GROUNDWATER_DEPTH',
        value: 14.2,
        unit: 'cusecs',
        observedAt: '2026-12-20T06:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(400);

    // Valid reading accepted
    const obsRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'GROUNDWATER_DEPTH',
        value: 14.2,
        unit: 'm bgl',
        observedAt: '2026-12-20T06:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(201);
    const originalObsId = obsRes.body.data.observation.id;
    expect(obsRes.body.data.observation.verificationStatus).toBe('PENDING_VERIFICATION');

    // Duplicate reading rejected (409 DUPLICATE_OBSERVATION)
    const dupRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'GROUNDWATER_DEPTH',
        value: 14.2,
        unit: 'm bgl',
        observedAt: '2026-12-20T06:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_OBSERVATION');

    // Correction record referencing supersedesObservationId preserves original
    const corrRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'GROUNDWATER_DEPTH',
        value: 14.6,
        unit: 'm bgl',
        observedAt: '2026-12-20T06:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
        supersedesObservationId: originalObsId,
        correctionReason: 'Corrected steel tape zero-offset reading.',
      })
      .expect(201);
    expect(corrRes.body.data.observation.supersedesObservationId).toBe(originalObsId);
    expect(corrRes.body.data.asset.waterObservations).toHaveLength(2);

    // Deactivate resource -> new observations blocked (409 RESOURCE_INACTIVE)
    const deactivated = await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/active')
      .set('Authorization', 'Bearer engChe')
      .send({
        isActive: false,
        reason: 'Well casing damaged pending rehabilitation.',
        expectedVersion: created.body.data.rowVersion,
      })
      .expect(200);
    expect(deactivated.body.data.isActive).toBe(false);
    expect(
      deactivated.body.data.publicationHistory.some(
        (h: { action: string }) => h.action === 'DEACTIVATED',
      ),
    ).toBe(true);

    const blockedObs = await request(app)
      .post('/api/v1/infrastructure/assets/TN-SLM-GW-601/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'GROUNDWATER_DEPTH',
        value: 15.0,
        unit: 'm bgl',
        observedAt: '2026-12-21T06:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(409);
    expect(blockedObs.body.error.code).toBe('RESOURCE_INACTIVE');
  });

  it('enforces separation of duties, 3-stage workflow, public field stripping, unpublish removal, and synthetic guards', async () => {
    const { app, auditEvents } = makeTestHarness();

    // 1. Synthetic record cannot be verified or published or exposed publicly
    const synthObs = await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'WATER_LEVEL',
        value: 20.5,
        unit: 'm',
        observedAt: '2026-12-20T09:00:00.000Z',
        dataOrigin: 'SYNTHETIC_DEMO',
      })
      .expect(201);

    await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/verify')
      .set('Authorization', 'Bearer engTwo')
      .send({ decision: 'VERIFIED' })
      .expect(400);

    await request(app)
      .post(`/api/v1/infrastructure/observations/${synthObs.body.data.observation.id}/verify`)
      .set('Authorization', 'Bearer engTwo')
      .send({ decision: 'VERIFIED' })
      .expect(400);

    await request(app)
      .post('/api/v1/infrastructure/assets/TN-CHE-RES-01/publish')
      .set('Authorization', 'Bearer gov')
      .send({})
      .expect(400);

    // 2. Register real non-synthetic resource by engChe
    await request(app)
      .post('/api/v1/infrastructure/assets')
      .set('Authorization', 'Bearer engChe')
      .send({
        assetRef: 'TN-MDU-LAK-701',
        nameEn: 'Madakkulam Lake',
        nameTa: 'மாடக்குளம் ஏரி',
        category: 'LAKE',
        districtCode: 'TN-MDU',
        adminJurisdiction: 'TN WRD Madurai Circle',
        lat: 9.91,
        lng: 78.08,
        capacityValue: 5.4,
        capacityUnit: 'MCM',
        dataSource: 'MANUAL_ENTRY',
        sourceProvider: 'TN WRD',
        sourceReference: 'WRD-MDU-701',
      })
      .expect(201);

    // Submitter (engChe) CANNOT verify or publish their own resource
    const selfVerRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/verify')
      .set('Authorization', 'Bearer engChe')
      .send({ decision: 'VERIFIED' })
      .expect(403);
    expect(selfVerRes.body.error.code).toBe('SELF_VERIFICATION_FORBIDDEN');

    const selfPubRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/publish')
      .set('Authorization', 'Bearer engChe')
      .send({})
      .expect(403);
    expect(selfPubRes.body.error.code).toBe('SELF_PUBLICATION_FORBIDDEN');

    // Cannot publish before independent verification
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/publish')
      .set('Authorization', 'Bearer gov')
      .send({})
      .expect(400);

    // Stage A: fieldChe submits two observations (one will be verified+published, one stays pending)
    const obsPubRes = await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'STORAGE_VOLUME',
        value: 3.8,
        unit: 'MCM',
        observedAt: '2026-12-19T08:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(201);
    const obsPubId = obsPubRes.body.data.observation.id;

    await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/observations')
      .set('Authorization', 'Bearer fieldChe')
      .send({
        measurementType: 'WATER_LEVEL',
        value: 4.1,
        unit: 'm',
        observedAt: '2026-12-20T08:00:00.000Z',
        dataOrigin: 'MANUAL_ENTRY',
      })
      .expect(201);

    // Verification queue contains the submitted resource and observations
    const queueRes = await request(app)
      .get('/api/v1/infrastructure/verification-queue')
      .set('Authorization', 'Bearer engTwo')
      .expect(200);
    expect(
      queueRes.body.data.some(
        (i: { entityType: string; assetRef: string }) =>
          i.entityType === 'RESOURCE' && i.assetRef === 'TN-MDU-LAK-701',
      ),
    ).toBe(true);

    // Stage B: engTwo independently verifies resource and one observation
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/verify')
      .set('Authorization', 'Bearer engTwo')
      .send({ decision: 'VERIFIED', note: 'Cross-checked against WRD register.' })
      .expect(200);

    await request(app)
      .post(`/api/v1/infrastructure/observations/${obsPubId}/verify`)
      .set('Authorization', 'Bearer engTwo')
      .send({ decision: 'VERIFIED', note: 'Confirmed gauge log sheet.' })
      .expect(200);

    // Not yet visible publicly because publicationStatus is still DRAFT
    const beforePub = await request(app)
      .get('/api/v1/public/water-resources?districtCode=TN-MDU')
      .expect(200);
    expect(beforePub.body.data.total).toBe(0);

    // Stage C: gov publishes resource and verified observation
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/publish')
      .set('Authorization', 'Bearer gov')
      .send({ note: 'Approved for citizen publication.' })
      .expect(200);

    await request(app)
      .post(`/api/v1/infrastructure/observations/${obsPubId}/publish`)
      .set('Authorization', 'Bearer gov')
      .send({ note: 'Approved reading.' })
      .expect(200);

    // Public list endpoint exposes only published record and strips internal fields
    const pubList = await request(app)
      .get('/api/v1/public/water-resources?districtCode=TN-MDU&category=LAKE&page=1&limit=10')
      .expect(200);
    expect(pubList.body.data.total).toBe(1);
    const pubItem = pubList.body.data.items[0];
    expect(pubItem.assetRef).toBe('TN-MDU-LAK-701');
    expect(pubItem.latestObservation.value).toBe(3.8);
    for (const internalField of [
      'id',
      'rowVersion',
      'registeredByUserId',
      'verifiedByUserId',
      'publishedByUserId',
      'verificationNote',
      'publicationNote',
      'recordedByUserId',
    ]) {
      expect(pubItem).not.toHaveProperty(internalField);
      expect(pubItem.latestObservation).not.toHaveProperty(internalField);
    }

    // Public detail endpoint supports measurementType and date range filters
    const detailRes = await request(app)
      .get(
        '/api/v1/public/water-resources/TN-MDU-LAK-701?measurementType=STORAGE_VOLUME&from=2026-12-18T00:00:00.000Z&to=2026-12-20T00:00:00.000Z',
      )
      .expect(200);
    expect(detailRes.body.data.totalObservations).toBe(1);

    const filteredEmpty = await request(app)
      .get('/api/v1/public/water-resources/TN-MDU-LAK-701?measurementType=WATER_LEVEL')
      .expect(200);
    expect(filteredEmpty.body.data.totalObservations).toBe(0);

    // Public district summary shows 38 districts with 1 published lake in TN-MDU
    const pubSummary = await request(app)
      .get('/api/v1/public/water-resources/summary/districts')
      .expect(200);
    expect(pubSummary.body.data.districts).toHaveLength(38);
    const mduPub = pubSummary.body.data.districts.find(
      (d: { districtCode: string }) => d.districtCode === 'TN-MDU',
    );
    expect(mduPub.publishedResourceCount).toBe(1);
    expect(mduPub.byCategory.LAKE).toBe(1);

    // Unpublish removes record immediately from public endpoints while preserving immutable history
    await request(app)
      .post('/api/v1/infrastructure/assets/TN-MDU-LAK-701/unpublish')
      .set('Authorization', 'Bearer gov')
      .send({ note: 'Temporarily withdrawn for resurvey verification.' })
      .expect(200);

    const afterUnpub = await request(app)
      .get('/api/v1/public/water-resources?districtCode=TN-MDU')
      .expect(200);
    expect(afterUnpub.body.data.total).toBe(0);
    await request(app).get('/api/v1/public/water-resources/TN-MDU-LAK-701').expect(404);

    const pubOverview = await request(app)
      .get('/api/v1/infrastructure/publication-overview')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(pubOverview.body.data.unpublishedResources).toBe(1);
    expect(
      pubOverview.body.data.history.some(
        (h: { action: string; assetRef: string }) =>
          h.assetRef === 'TN-MDU-LAK-701' && h.action === 'RESOURCE_UNPUBLISHED',
      ),
    ).toBe(true);

    // Verify self-verification and self-publication denials were audited
    expect(
      auditEvents.some(
        (e) => e.action === 'WATER_RESOURCE_SELF_VERIFY_DENIED' && e.outcome === 'DENY',
      ),
    ).toBe(true);
    expect(
      auditEvents.some(
        (e) => e.action === 'WATER_RESOURCE_SELF_PUBLISH_DENIED' && e.outcome === 'DENY',
      ),
    ).toBe(true);
  });

  it('returns honest empty UNCONFIGURED_FAIL_CLOSED responses on public water endpoints when DB is unconfigured', async () => {
    const unconfiguredService = new InfrastructureIntelligenceService(
      createUnconfiguredInfrastructureRepository(),
    );
    const { app } = makeTestHarness(unconfiguredService);

    const listRes = await request(app).get('/api/v1/public/water-resources').expect(200);
    expect(listRes.body.data).toMatchObject({
      items: [],
      total: 0,
      persistenceMode: 'UNCONFIGURED',
    });

    const summaryRes = await request(app)
      .get('/api/v1/public/water-resources/summary/districts')
      .expect(200);
    expect(summaryRes.body.data.persistenceMode).toBe('UNCONFIGURED');
    expect(summaryRes.body.data.districts).toHaveLength(38);
    expect(
      summaryRes.body.data.districts.every(
        (d: { publishedResourceCount: number }) => d.publishedResourceCount === 0,
      ),
    ).toBe(true);

    await request(app).get('/api/v1/public/water-resources/TN-CHE-RES-01').expect(404);
  });
});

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
  const dataImportsService = new DataImportsService(infrastructureService);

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
    dataImportsService,
  });

  return { app, auditEvents };
}

describe('Stage 14 Verified Water Data Integration API', () => {
  it('enforces auth, RBAC, and template download', async () => {
    const { app } = makeTestHarness();

    await request(app).get('/api/v1/data-imports/readiness').expect(401);
    await request(app)
      .get('/api/v1/data-imports/readiness')
      .set('Authorization', 'Bearer sys')
      .expect(403);
    await request(app)
      .get('/api/v1/data-imports/batches')
      .set('Authorization', 'Bearer fieldChe')
      .expect(403);

    const tplRes = await request(app)
      .get('/api/v1/data-imports/templates/RESERVOIRS')
      .set('Authorization', 'Bearer engChe')
      .expect(200);
    expect(tplRes.headers['content-type']).toMatch(/text\/csv/);
    expect(tplRes.text).toContain('assetRef,nameEn,nameTa,districtCode,adminJurisdiction');

    const readiness = await request(app)
      .get('/api/v1/data-imports/readiness')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(readiness.body.data.scadaIntegrationStatus).toBe('NOT_CONNECTED');
    expect(readiness.body.data.syntheticAssetCount).toBeGreaterThan(0);
  });

  it('runs upload -> validate -> report -> submit -> separation-of-duties approval -> execute import -> readiness update', async () => {
    const { app, auditEvents } = makeTestHarness();

    const csv = [
      'assetRef,nameEn,nameTa,districtCode,adminJurisdiction,lat,lng,capacityValue,capacityUnit',
      'TN-CHE-RES-801,Adyar Verified Basin,அடையாறு சரிபார்க்கப்பட்ட நீர்த்தேக்கம்,TN-CHE,CMWSSB Zone 13,13.0012,80.2565,12.5,MCM',
      'TN-CHE-RES-802,Unmapped Pallikaranai Sump,வரைபடமற்ற பள்ளிக்கரணை தொட்டி,TN-CHE,CMWSSB Zone 14,,,4.2,MCM',
      'TN-CHE-RES-801,Duplicate Basin Row,நகல் வரிசை,TN-CHE,CMWSSB Zone 13,13.0012,80.2565,12.5,MCM',
      'TN-CHE-RES-803,Out Of Bounds Row,எல்லை வெளியே,TN-CHE,CMWSSB Zone 13,28.61,77.20,3.0,MCM',
    ].join('\n');

    const uploadRes = await request(app)
      .post('/api/v1/data-imports/batches')
      .set('Authorization', 'Bearer engChe')
      .send({
        datasetCategory: 'RESERVOIRS',
        originalFilename: 'chennai-reservoirs-q4.csv',
        districtCode: 'TN-CHE',
        sourceClassification: 'VERIFIED_IMPORT',
        csvContent: csv,
      })
      .expect(201);

    const batch = uploadRes.body.data;
    expect(batch.status).toBe('VALIDATED');
    expect(batch.totalRows).toBe(4);
    expect(batch.validRows).toBe(2);
    expect(batch.duplicateRows).toBe(1);
    expect(batch.invalidRows).toBe(1);
    expect(batch.approvedRows).toBe(2);

    // Validation report CSV download
    const reportRes = await request(app)
      .get(`/api/v1/data-imports/batches/${batch.importRef}/report`)
      .set('Authorization', 'Bearer engChe')
      .expect(200);
    expect(reportRes.headers['content-type']).toMatch(/text\/csv/);
    expect(reportRes.text).toContain('Duplicate asset reference');
    expect(reportRes.text).toContain('Tamil Nadu bounds');
    expect(reportRes.text).toContain('UNMAPPED');

    // Cross-district engineer cannot read Chennai batch
    await request(app)
      .get(`/api/v1/data-imports/batches/${batch.importRef}`)
      .set('Authorization', 'Bearer engMdu')
      .expect(403);

    // Submit for approval
    const submitRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/submit`)
      .set('Authorization', 'Bearer engChe')
      .send({ expectedVersion: batch.rowVersion, notes: 'Verified against district survey register.' })
      .expect(200);
    expect(submitRes.body.data.status).toBe('PENDING_APPROVAL');

    // Self-approval forbidden
    const selfApproveRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/approve`)
      .set('Authorization', 'Bearer engChe')
      .send({ expectedVersion: submitRes.body.data.rowVersion })
      .expect(403);
    expect(selfApproveRes.body.error.code).toBe('SELF_APPROVAL_FORBIDDEN');

    // GOV_ADMIN approves batch
    const approveRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/approve`)
      .set('Authorization', 'Bearer gov')
      .send({ expectedVersion: submitRes.body.data.rowVersion, notes: 'Approved for registry import.' })
      .expect(200);
    expect(approveRes.body.data.status).toBe('APPROVED');
    expect(approveRes.body.data.approvedByUserId).toBe('u-gov-che');

    // Engineer executes import
    const execRes = await request(app)
      .post(`/api/v1/data-imports/batches/${batch.importRef}/execute`)
      .set('Authorization', 'Bearer engChe')
      .send({ expectedVersion: approveRes.body.data.rowVersion })
      .expect(200);
    expect(execRes.body.data.status).toBe('IMPORTED');
    expect(execRes.body.data.importedRows).toBe(2);
    expect(execRes.body.data.resultSummary.unmappedCount).toBe(1);
    expect(execRes.body.data.resultSummary.skippedCount).toBe(2);

    // Imported assets now appear in Stage 13 infrastructure registry with VERIFIED_IMPORT provenance
    const mappedAsset = await request(app)
      .get('/api/v1/infrastructure/assets/TN-CHE-RES-801')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(mappedAsset.body.data.dataSource).toBe('VERIFIED_IMPORT');
    expect(mappedAsset.body.data.coordinateStatus).toBe('MAPPED');

    const unmappedAsset = await request(app)
      .get('/api/v1/infrastructure/assets/TN-CHE-RES-802')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(unmappedAsset.body.data.dataSource).toBe('VERIFIED_IMPORT');
    expect(unmappedAsset.body.data.coordinateStatus).toBe('UNMAPPED');

    // Readiness reflects updated counts
    const readinessRes = await request(app)
      .get('/api/v1/data-imports/readiness')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(readinessRes.body.data.verifiedAssetCount).toBeGreaterThanOrEqual(2);
    expect(readinessRes.body.data.unmappedAssetCount).toBeGreaterThanOrEqual(1);
    expect(readinessRes.body.data.importedCount).toBe(1);
    expect(readinessRes.body.data.scadaIntegrationStatus).toBe('NOT_CONNECTED');

    expect(auditEvents.some((e) => e.action === 'DATA_IMPORT_UPLOADED')).toBe(true);
    expect(auditEvents.some((e) => e.action === 'DATA_IMPORT_SUBMITTED')).toBe(true);
    expect(auditEvents.some((e) => e.action === 'DATA_IMPORT_APPROVED')).toBe(true);
    expect(auditEvents.some((e) => e.action === 'DATA_IMPORT_EXECUTED')).toBe(true);
  });

  it('supports rejection workflow and blocks upgrading SYNTHETIC_DEMO assets to VERIFIED_IMPORT', async () => {
    const { app, auditEvents } = makeTestHarness();

    // Rejection flow
    const validCsv = [
      'assetRef,nameEn,nameTa,districtCode,adminJurisdiction',
      'TN-CHE-OHT-905,Rejection Test Tank,நிராகரிப்பு சோதனை தொட்டி,TN-CHE,CMWSSB Zone 9',
    ].join('\n');

    const upRes = await request(app)
      .post('/api/v1/data-imports/batches')
      .set('Authorization', 'Bearer engChe')
      .send({
        datasetCategory: 'STORAGE_TANKS',
        originalFilename: 'reject-test.csv',
        districtCode: 'TN-CHE',
        sourceClassification: 'VERIFIED_IMPORT',
        csvContent: validCsv,
      })
      .expect(201);

    const subRes = await request(app)
      .post(`/api/v1/data-imports/batches/${upRes.body.data.importRef}/submit`)
      .set('Authorization', 'Bearer engChe')
      .send({ expectedVersion: upRes.body.data.rowVersion })
      .expect(200);

    const rejRes = await request(app)
      .post(`/api/v1/data-imports/batches/${upRes.body.data.importRef}/reject`)
      .set('Authorization', 'Bearer gov')
      .send({
        expectedVersion: subRes.body.data.rowVersion,
        reason: 'Source register signature missing on annexure.',
      })
      .expect(200);
    expect(rejRes.body.data.status).toBe('REJECTED');
    expect(rejRes.body.data.rejectionReason).toContain('signature missing');
    expect(auditEvents.some((e) => e.action === 'DATA_IMPORT_REJECTED')).toBe(true);

    // Block SYNTHETIC_DEMO -> VERIFIED_IMPORT overwrite
    const overwriteCsv = [
      'assetRef,nameEn,nameTa,districtCode,adminJurisdiction',
      'TN-CHE-RES-01,Attempted Demo Overwrite,டெமோ மாற்ற முயற்சி,TN-CHE,CMWSSB',
    ].join('\n');

    const blockedRes = await request(app)
      .post('/api/v1/data-imports/batches')
      .set('Authorization', 'Bearer engChe')
      .send({
        datasetCategory: 'RESERVOIRS',
        originalFilename: 'synthetic-overwrite.csv',
        districtCode: 'TN-CHE',
        sourceClassification: 'VERIFIED_IMPORT',
        csvContent: overwriteCsv,
      })
      .expect(201);

    expect(blockedRes.body.data.status).toBe('FAILED');
    expect(blockedRes.body.data.duplicateRows).toBe(1);
    expect(blockedRes.body.data.validRows).toBe(0);
    expect(blockedRes.body.data.rows[0].errors[0].code).toBe('SYNTHETIC_UPGRADE_BLOCKED');

    // Original seeded demo reservoir remains SYNTHETIC_DEMO
    const demoAsset = await request(app)
      .get('/api/v1/infrastructure/assets/TN-CHE-RES-01')
      .set('Authorization', 'Bearer gov')
      .expect(200);
    expect(demoAsset.body.data.dataSource).toBe('SYNTHETIC_DEMO');
  });
});

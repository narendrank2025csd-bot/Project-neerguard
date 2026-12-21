import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import type { TokenVerifier, VerifiedIdentity } from '../../server/auth/token-verification.ts';
import type { ProvisionedUserRecord, UserProvisioner } from '../../server/auth/user-provisioning.ts';
import { loadEnv } from '../../server/config/env.ts';
import type { LeakageIntelligenceStore } from '../../server/db/repositories/leakage-intelligence.repository.ts';
import { createAuthenticationService } from '../../server/services/authentication.service.ts';
import { LeakageIntelligenceService } from '../../server/services/leakage-intelligence.service.ts';
import type { SecurityAuditRecorder } from '../../server/services/permissions.service.ts';

const DISTRICT_CHE = '11111111-1111-4111-8111-111111111111';
const DISTRICT_MDU = '33333333-3333-4333-8333-333333333333';
const ZONE_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ANOM_1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const BATCH_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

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

function makeApp() {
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
      auditEvents.push(entry);
    },
  };

  const sampleAnomaly = {
    id: ANOM_1,
    zoneId: ZONE_1,
    zoneCode: 'DMA-CHE-01',
    zoneNameEn: 'Royapuram North',
    zoneNameTa: 'ராயபுரம் வடக்கு',
    districtId: DISTRICT_CHE,
    districtCode: 'TN-CHE',
    districtNameEn: 'Chennai',
    districtNameTa: 'சென்னை',
    meterId: null,
    meterCode: null,
    meterStatus: null,
    meterLastCalibratedAt: null,
    pipelineSegmentId: null,
    pipelineSegmentCode: null,
    pipeMaterial: null,
    pipeDiameterMm: null,
    pipeLengthM: null,
    pipeInstalledYear: null,
    pipeConditionScore: null,
    dedupKey: 'wi-api-1',
    anomalyType: 'NIGHT_FLOW_SPIKE' as const,
    severity: 'HIGH' as const,
    status: 'NEW' as const,
    priorityScore: 68.5,
    priorityBand: 'HIGH' as const,
    priorityVersion: 'LI-PRIORITY-1.0.0',
    priorityFactorsJson: null,
    detectedAt: '2026-11-20T03:00:00.000Z',
    windowStart: '2026-11-19T00:00:00.000Z',
    windowEnd: '2026-11-20T03:00:00.000Z',
    observedValue: 16.5,
    baselineValue: 10.2,
    deviationScore: 61.76,
    unit: 'L/s',
    estimatedExcessKl: 95,
    calculationBasis: 'MODEL_ESTIMATE' as const,
    engineName: 'neerguard-wi-rules',
    engineVersion: 'WI-RULES-1.2.0',
    explanationFactorsJson: { zScore: 3.2 },
    triagedBy: null,
    triagedAt: null,
    triageNotes: null,
    rowVersion: 1,
    updatedAt: '2026-11-20T03:00:00.000Z',
    dataOrigin: 'SYNTHETIC_DEMO' as const,
    batchId: BATCH_1,
  };

  const store: LeakageIntelligenceStore = {
    isConfigured: true,
    async loadDataset() {
      return {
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
          },
        ],
        anomalies: [sampleAnomaly],
        assessments: [],
        inspections: [],
        balanceSnapshots: [],
        audits: [],
      };
    },
    async findAnomalyById(_scope, id) {
      if (id !== ANOM_1) return null;
      return {
        anomaly: sampleAnomaly,
        assessments: [],
        inspections: [],
        balanceSnapshots: [],
        audits: [],
      };
    },
    async resolveProvenanceBatchIdForOrigin() {
      return BATCH_1;
    },
    async ingestSignals() {
      return { insertedIds: [], skippedDuplicateCount: 0 };
    },
    async withTransaction(fn) {
      return fn({
        async acquireAdvisoryLock() {},
        async lockAnomalyForUpdate() {
          return sampleAnomaly;
        },
        async loadInspectionsForAnomaly() {
          return [];
        },
        async loadAssessmentsForAnomaly() {
          return [];
        },
        async loadAuditsForAnomaly() {
          return [];
        },
        async updateAnomalyTriage(input) {
          return { ...sampleAnomaly, status: input.status, rowVersion: sampleAnomaly.rowVersion + 1 };
        },
        async updateAnomalyPriority(input) {
          return {
            ...sampleAnomaly,
            priorityScore: input.priorityScore,
            priorityBand: input.priorityBand,
            priorityVersion: input.priorityVersion,
            rowVersion: input.expectedRowVersion + 1,
          };
        },
        async setAssessmentFieldVerified() {
          return [];
        },
        async replaceAssessments(input) {
          return {
            previousAssessments: [],
            assessments: [],
            updatedAnomaly: { ...sampleAnomaly, rowVersion: input.expectedRowVersion + 1 },
          };
        },
        async createOpenInspectionFromAnomaly() {
          throw new Error('not reached');
        },
        async appendAudit(input) {
          return {
            id: 'aud-1',
            action: input.action,
            actorUserId: input.actorUserId,
            actorRoleSnapshot: input.actorRoleSnapshot,
            resourceType: input.resourceType,
            resourceId: input.resourceId,
            outcome: input.outcome,
            occurredAt: new Date().toISOString(),
            metadataJson: input.metadataJson,
          };
        },
      });
    },
    async appendAudit(input) {
      auditEvents.push(input);
      return {
        id: 'aud-2',
        action: input.action,
        actorUserId: input.actorUserId,
        actorRoleSnapshot: input.actorRoleSnapshot,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        outcome: input.outcome,
        occurredAt: new Date().toISOString(),
        metadataJson: input.metadataJson,
      };
    },
  };

  const env = loadEnv({ NODE_ENV: 'test', AUTH_MODE: 'FIREBASE' });
  const app = createApiApp(env, {
    tokenVerifier,
    authService: createAuthenticationService(provisioner),
    auditRecorder,
    leakageService: new LeakageIntelligenceService(store),
  });
  return { app, auditEvents };
}

describe('/api/v1/leakage RBAC, scoping, and validation', () => {
  it('allows GOV_ADMIN read-only and blocks writes with 403', async () => {
    const { app } = makeApp();
    const overview = await request(app)
      .get('/api/v1/leakage/overview')
      .set('Authorization', 'Bearer gov');
    expect(overview.status).toBe(200);
    expect(overview.body.data.summary.estimatedExcessBasis).toBe('MODEL_ESTIMATE');
    expect(overview.body.data.summary.stage7ResidualBasis).toBe('DERIVED_BALANCE');

    const write = await request(app)
      .post(`/api/v1/leakage/cases/${ANOM_1}/triage`)
      .set('Authorization', 'Bearer gov')
      .send({ targetStatus: 'UNDER_REVIEW', expectedRowVersion: 1 });
    expect(write.status).toBe(403);
  });

  it('denies FIELD_OFFICER and SYSTEM_ADMIN access with 403', async () => {
    const { app } = makeApp();
    for (const token of ['field', 'sys']) {
      const res = await request(app)
        .get('/api/v1/leakage/cases')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });

  it('enforces district scope and rejects untrusted extra fields via strictObject', async () => {
    const { app } = makeApp();

    const deniedDistrict = await request(app)
      .get(`/api/v1/leakage/overview?districtId=${DISTRICT_MDU}`)
      .set('Authorization', 'Bearer eng');
    expect(deniedDistrict.status).toBe(403);

    const untrustedBody = await request(app)
      .post(`/api/v1/leakage/cases/${ANOM_1}/triage`)
      .set('Authorization', 'Bearer eng')
      .send({
        targetStatus: 'UNDER_REVIEW',
        expectedRowVersion: 1,
        role: 'SYSTEM_ADMIN',
        isFieldVerified: true,
        dataOrigin: 'SENSOR_IOT',
      });
    expect(untrustedBody.status).toBe(400);

    const badWeights = await request(app)
      .put(`/api/v1/leakage/cases/${ANOM_1}/assessments`)
      .set('Authorization', 'Bearer eng')
      .send({
        expectedRowVersion: 1,
        items: [
          { causeCategory: 'PHYSICAL_LEAKAGE', estimatedCauseWeightPct: 60, evidenceSummary: 'Too low sum.' },
          { causeCategory: 'METER_INACCURACY', estimatedCauseWeightPct: 30, evidenceSummary: 'Totals 90%.' },
        ],
      });
    expect(badWeights.status).toBe(400);

    const okTriage = await request(app)
      .post(`/api/v1/leakage/cases/${ANOM_1}/triage`)
      .set('Authorization', 'Bearer eng')
      .send({ targetStatus: 'UNDER_REVIEW', expectedRowVersion: 1, note: 'Starting review.' });
    expect(okTriage.status).toBe(200);
  });
});

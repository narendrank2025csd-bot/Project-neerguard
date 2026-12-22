import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';
import type { NeerguardDatabase } from '../../server/db/index.ts';
import {
  createInMemoryComplaintRepository,
  createPostgresComplaintRepository,
  type StoredComplaintRecord,
} from '../../server/db/repositories/complaints.repository.ts';
import { AppError } from '../../server/middleware/error-handler.ts';
import { CitizenPortalService } from '../../server/services/citizen-portal.service.ts';
import type { AccessScope } from '../../shared/permissions.ts';

const STATEWIDE_SCOPE: AccessScope = {
  hasStatewideRead: true,
  districtIds: [],
  zoneIds: [],
};

describe('Stage 12 complaint persistence layer & DB health probe', () => {
  it('supports full repository lifecycle with optimistic locking and separation of duties in demo repo', async () => {
    const repo = createInMemoryComplaintRepository([]);
    expect(repo.mode).toBe('IN_MEMORY_DEMO');

    const created = await repo.create({
      category: 'WATER_LEAKAGE',
      districtId: 'dist-che',
      districtCode: 'TN-CHE',
      districtNameEn: 'Chennai',
      districtNameTa: 'சென்னை',
      location: 'Anna Salai Junction',
      description: 'Steady clean-water leak near curb valve chamber.',
      priority: 'HIGH',
      assignedDepartmentEn: 'CMWSSB Intake Desk',
      assignedDepartmentTa: 'சென்னை வரவேற்புப் பிரிவு',
      dueAt: '2026-12-25T00:00:00.000Z',
      attachmentName: 'leak.jpg',
      attachmentMimeType: 'image/jpeg',
      attachmentSizeBytes: 120000,
      dataOrigin: 'SYNTHETIC_DEMO',
      initialUpdate: {
        status: 'SUBMITTED',
        milestoneKey: 'RECEIVED',
        noteEn: 'Registered under __REF__.',
        noteTa: '__REF__ பதிவு செய்யப்பட்டது.',
        updatedAt: '2026-12-21T00:00:00.000Z',
        actorDepartmentEn: 'NEERGUARD Citizen Desk',
        actorDepartmentTa: 'நீர்கார்ட்',
      },
      initialAudit: {
        actorUserId: 'citizen-public',
        actorRole: 'CITIZEN',
        action: 'COMPLAINT_SUBMITTED',
        previousState: null,
        newState: 'SUBMITTED',
        reason: null,
        timestamp: '2026-12-21T00:00:00.000Z',
      },
    });

    expect(created.referenceNumber).toMatch(/^NG-TN-\d{4}-1001$/);
    expect(created.publicUpdates[0].noteEn).toContain(created.referenceNumber);
    expect(created.publicUpdates[0].noteEn).not.toContain('__REF__');
    expect(created.rowVersion).toBe(1);

    const lookedUp = await repo.findByReference(created.referenceNumber.toLowerCase());
    expect(lookedUp?.id).toBe(created.id);

    // Stale version fails with 409 VERSION_CONFLICT
    await expect(
      repo.applyTransition({
        complaintId: created.id,
        expectedVersion: 99,
        newStatus: 'UNDER_REVIEW',
        updatedAt: '2026-12-21T01:00:00.000Z',
        publicUpdate: {
          status: 'UNDER_REVIEW',
          milestoneKey: 'REVIEW_COMPLETED',
          noteEn: 'Reviewing.',
          noteTa: 'ஆய்வில் உள்ளது.',
          updatedAt: '2026-12-21T01:00:00.000Z',
          actorDepartmentEn: 'Intake',
          actorDepartmentTa: 'வரவேற்பு',
        },
        auditEvent: {
          complaintReference: created.referenceNumber,
          actorUserId: 'eng-1',
          actorRole: 'ENGINEER',
          action: 'STATUS_UNDER_REVIEW',
          previousState: 'SUBMITTED',
          newState: 'UNDER_REVIEW',
          reason: null,
          timestamp: '2026-12-21T01:00:00.000Z',
        },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'VERSION_CONFLICT' });

    const withAction = await repo.addCorrectiveAction({
      complaintId: created.id,
      expectedVersion: 1,
      newStatus: 'ACTION_REQUIRED',
      actionDescription: 'Replace cracked coupling sleeve on 150mm feeder.',
      startDate: '2026-12-21',
      completionDate: '2026-12-21',
      workStatus: 'COMPLETED',
      remarks: 'Pressure tested.',
      recordedByUserId: 'field-officer-1',
      recordedByRole: 'FIELD_OFFICER',
      updatedAt: '2026-12-21T02:00:00.000Z',
      publicUpdate: {
        status: 'ACTION_REQUIRED',
        milestoneKey: 'ACTION_UNDERWAY',
        noteEn: 'Repair complete.',
        noteTa: 'பழுதுபார்ப்பு முடிந்தது.',
        updatedAt: '2026-12-21T02:00:00.000Z',
        actorDepartmentEn: 'Field Team',
        actorDepartmentTa: 'களக் குழு',
      },
      auditEvent: {
        complaintReference: created.referenceNumber,
        actorUserId: 'field-officer-1',
        actorRole: 'FIELD_OFFICER',
        action: 'CORRECTIVE_ACTION_RECORDED',
        previousState: 'SUBMITTED',
        newState: 'ACTION_REQUIRED',
        reason: 'Work status: COMPLETED',
        timestamp: '2026-12-21T02:00:00.000Z',
      },
    });

    const actionId = withAction.correctiveActions[0].id;

    // Self-verification blocked with 403 SELF_VERIFICATION_FORBIDDEN
    await expect(
      repo.verifyCorrectiveAction({
        complaintId: created.id,
        actionId,
        expectedVersion: withAction.rowVersion,
        outcome: 'VERIFIED',
        verificationNotes: 'Self-checking my own repair.',
        verifiedByUserId: 'field-officer-1',
        verifiedByRole: 'FIELD_OFFICER',
        updatedAt: '2026-12-21T03:00:00.000Z',
        auditEvent: {
          complaintReference: created.referenceNumber,
          actorUserId: 'field-officer-1',
          actorRole: 'FIELD_OFFICER',
          action: 'CORRECTIVE_ACTION_VERIFIED',
          previousState: 'ACTION_REQUIRED',
          newState: 'ACTION_REQUIRED',
          reason: 'Self-check',
          timestamp: '2026-12-21T03:00:00.000Z',
        },
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'SELF_VERIFICATION_FORBIDDEN' });

    // Independent verifier succeeds and bumps rowVersion
    const verified = await repo.verifyCorrectiveAction({
      complaintId: created.id,
      actionId,
      expectedVersion: withAction.rowVersion,
      outcome: 'VERIFIED',
      verificationNotes: 'Independently checked pressure gauge reading.',
      verifiedByUserId: 'engineer-2',
      verifiedByRole: 'ENGINEER',
      updatedAt: '2026-12-21T03:00:00.000Z',
      auditEvent: {
        complaintReference: created.referenceNumber,
        actorUserId: 'engineer-2',
        actorRole: 'ENGINEER',
        action: 'CORRECTIVE_ACTION_VERIFIED',
        previousState: 'ACTION_REQUIRED',
        newState: 'ACTION_REQUIRED',
        reason: 'Verified independently',
        timestamp: '2026-12-21T03:00:00.000Z',
      },
    });
    expect(verified.rowVersion).toBe(3);
    expect(verified.correctiveActions[0].verificationOutcome).toBe('VERIFIED');
  });

  it('propagates MANUAL_ENTRY provenance when CitizenPortalService runs with a POSTGRES-mode repository', async () => {
    const inner = createInMemoryComplaintRepository([]);
    let recordedDataOrigin: string | null = null;
    const pgModeAdapter = {
      ...inner,
      mode: 'POSTGRES' as const,
      async create(payload: Parameters<typeof inner.create>[0]): Promise<StoredComplaintRecord> {
        recordedDataOrigin = payload.dataOrigin;
        return inner.create(payload);
      },
    };

    const service = new CitizenPortalService(pgModeAdapter);
    expect(service.getPersistenceMode()).toBe('POSTGRES');

    const submitted = await service.submitComplaint({
      category: 'LOW_PRESSURE',
      districtCode: 'TN-CHE',
      location: 'Mylapore Tank Road',
      description: 'Very weak morning supply pressure reported across street.',
    });

    expect(recordedDataOrigin).toBe('MANUAL_ENTRY');
    expect(submitted.dataOrigin).toBe('MANUAL_ENTRY');

    const list = await service.listComplaintsForOps(STATEWIDE_SCOPE);
    expect(list.dataOrigin).toBe('MANUAL_ENTRY');
    expect(list.metrics.total).toBe(1);
    expect(list.metrics.newCount).toBe(1);
  });

  it('enforces optimistic locking and separation of duties inside Postgres repository transactions', async () => {
    let txWrapped = false;
    const fakeTx = {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [], // Simulate 0 rows updated due to row_version mismatch
          }),
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ id: 'act-1', recordedByUserId: 'officer-same' }],
          }),
        }),
      }),
    };

    const repo = createPostgresComplaintRepository(
      () => fakeTx as unknown as NeerguardDatabase,
      async (work) => {
        txWrapped = true;
        return work(fakeTx as never);
      },
    );

    await expect(
      repo.applyTransition({
        complaintId: 'cmp-1',
        expectedVersion: 1,
        newStatus: 'UNDER_REVIEW',
        updatedAt: '2026-12-21T01:00:00.000Z',
        publicUpdate: {
          status: 'UNDER_REVIEW',
          milestoneKey: 'REVIEW_COMPLETED',
          noteEn: 'Under review.',
          noteTa: 'ஆய்வில்.',
          updatedAt: '2026-12-21T01:00:00.000Z',
          actorDepartmentEn: 'Intake',
          actorDepartmentTa: 'வரவேற்பு',
        },
        auditEvent: {
          complaintReference: 'NG-TN-2026-9999',
          actorUserId: 'eng-1',
          actorRole: 'ENGINEER',
          action: 'STATUS_UNDER_REVIEW',
          previousState: 'SUBMITTED',
          newState: 'UNDER_REVIEW',
          reason: null,
          timestamp: '2026-12-21T01:00:00.000Z',
        },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'VERSION_CONFLICT',
    );
    expect(txWrapped).toBe(true);

    await expect(
      repo.verifyCorrectiveAction({
        complaintId: 'cmp-1',
        actionId: 'act-1',
        expectedVersion: 1,
        outcome: 'VERIFIED',
        verificationNotes: 'Attempted self-verification.',
        verifiedByUserId: 'officer-same',
        verifiedByRole: 'FIELD_OFFICER',
        updatedAt: '2026-12-21T02:00:00.000Z',
        auditEvent: {
          complaintReference: 'NG-TN-2026-9999',
          actorUserId: 'officer-same',
          actorRole: 'FIELD_OFFICER',
          action: 'CORRECTIVE_ACTION_VERIFIED',
          previousState: 'ACTION_REQUIRED',
          newState: 'ACTION_REQUIRED',
          reason: 'Self',
          timestamp: '2026-12-21T02:00:00.000Z',
        },
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AppError && err.statusCode === 403 && err.code === 'SELF_VERIFICATION_FORBIDDEN',
    );
  });

  it('exposes GET /api/v1/health/db in default fail-closed mode with zero secrets', async () => {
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
    const app = createApiApp(env);

    const res = await request(app).get('/api/v1/health/db');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      configured: false,
      reachable: false,
      coreSchemaReady: false,
      complaintsSchemaReady: false,
      infrastructureSchemaReady: false,
      dataImportsSchemaReady: false,
      directorySchemaReady: false,
      appliedMigrationsCount: null,
      diagnosticCode: 'NOT_CONFIGURED',
      complaintPersistenceMode: 'UNCONFIGURED',
      dataMode: 'UNCONFIGURED_FAIL_CLOSED',
      inMemoryDemoEnabled: false,
      latencyMs: null,
    });
    expect(res.body.meta.dataOrigin).toBe('SYSTEM');

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('SQL_PASSWORD');
    expect(serialized).not.toContain('SQL_HOST');
    expect(serialized).not.toContain('postgres://');

    const demoApp = createApiApp(
      loadEnv({
        NODE_ENV: 'test',
        PORT: '3000',
        APP_URL: 'http://localhost:3000',
        SQL_HOST: '',
        SQL_DB_NAME: '',
        SQL_USER: '',
        FIREBASE_PROJECT_ID: '',
        GEMINI_API_KEY: '',
        ENABLE_IN_MEMORY_DEMO: 'true',
      }),
    );
    const demoRes = await request(demoApp).get('/api/v1/health/db');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.data.complaintPersistenceMode).toBe('IN_MEMORY_DEMO');
    expect(demoRes.body.data.dataMode).toBe('IN_MEMORY_DEMO');
    expect(demoRes.body.data.inMemoryDemoEnabled).toBe(true);
  });
});

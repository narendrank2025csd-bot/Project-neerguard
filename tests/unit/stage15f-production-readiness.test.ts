import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { isDatabaseConfigured, loadEnv } from '../../server/config/env.ts';
import { isConnectionError, wrapDatabaseError } from '../../server/db/errors.ts';
import {
  createInMemoryComplaintRepository,
  createUnconfiguredComplaintRepository,
  type CreateComplaintPersistencePayload,
} from '../../server/db/repositories/complaints.repository.ts';
import { listMigrationFiles } from '../../server/db/utils/postgis-migration.ts';
import { CitizenPortalService } from '../../server/services/citizen-portal.service.ts';
import { getMessages } from '../../src/i18n/index.ts';

describe('Stage 15F — Production Database Integration & Public Beta Readiness', () => {
  it('requires SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD in isDatabaseConfigured', () => {
    const base = loadEnv({ NODE_ENV: 'production' });
    expect(isDatabaseConfigured(base)).toBe(false);
    expect(
      isDatabaseConfigured({
        ...base,
        SQL_HOST: 'db.internal',
        SQL_DB_NAME: 'neerguard',
        SQL_USER: 'neerguard_app',
        SQL_PASSWORD: '',
      }),
    ).toBe(false);
    expect(
      isDatabaseConfigured({
        ...base,
        SQL_HOST: 'db.internal',
        SQL_DB_NAME: 'neerguard',
        SQL_USER: 'neerguard_app',
        SQL_PASSWORD: 'configured-password',
      }),
    ).toBe(true);
  });

  it('classifies serialization/deadlock conflicts and auth errors accurately', () => {
    const serialization = wrapDatabaseError({ code: '40001', message: 'could not serialize' }, 'tx');
    const deadlock = wrapDatabaseError({ code: '40P01', message: 'deadlock detected' }, 'tx');
    expect(serialization.code).toBe('CONFLICT');
    expect(deadlock.code).toBe('CONFLICT');
    expect(isConnectionError({ code: '28P01', message: 'password authentication failed' })).toBe(true);
    expect(isConnectionError({ code: '28000', message: 'invalid authorization' })).toBe(true);
  });

  it('maintains sequential forward-only migrations through 0014 without destructive DDL', () => {
    const migrationsDir = path.resolve(process.cwd(), 'server/db/migrations');
    const files = listMigrationFiles(migrationsDir);
    expect(files.length).toBeGreaterThanOrEqual(15);
    expect(files[files.length - 1]).toBe('0014_government_source_registry.sql');

    const sql0012 = fs.readFileSync(path.join(migrationsDir, '0012_public_beta_readiness.sql'), 'utf8');
    expect(sql0012).toContain('ALTER COLUMN district_id DROP NOT NULL');
    expect(sql0012).toContain('chk_citizen_complaints_district_code_format');
    expect(sql0012).toContain('idx_citizen_complaints_admin_district_status');
    expect(sql0012).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/i);
  });

  it('passes null districtId for non-seeded TN districts and real UUID for seeded districts', async () => {
    const captured: CreateComplaintPersistencePayload[] = [];
    const baseRepo = createInMemoryComplaintRepository([]);
    const spyRepo = {
      ...baseRepo,
      mode: 'POSTGRES' as const,
      async create(payload: CreateComplaintPersistencePayload) {
        captured.push(payload);
        return baseRepo.create(payload);
      },
    };
    const service = new CitizenPortalService(spyRepo);

    await service.submitComplaint({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-SLM',
      location: 'Five Roads Junction, Salem',
      description: 'Clean water leaking from main distribution valve since morning.',
    });
    await service.submitComplaint({
      category: 'LOW_PRESSURE',
      districtCode: 'TN-CHE',
      location: 'Royapuram North Main Road',
      description: 'Low morning supply pressure reported across multiple streets.',
    });

    expect(captured[0]?.districtCode).toBe('TN-SLM');
    expect(captured[0]?.districtId).toBeNull();
    expect(captured[1]?.districtCode).toBe('TN-CHE');
    expect(captured[1]?.districtId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('keeps DATABASE_NOT_CONFIGURED machine code while showing citizen-friendly error text', async () => {
    const repo = createUnconfiguredComplaintRepository();
    await expect(repo.listAll()).rejects.toMatchObject({
      statusCode: 503,
      code: 'DATABASE_NOT_CONFIGURED',
    });
    try {
      await repo.listAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      expect(msg).not.toMatch(/PostgreSQL|SQL_HOST|env|configuration/i);
    }
  });

  it('ensures citizen-facing EN and TA copy contains zero internal database jargon', () => {
    const forbidden = /PostgreSQL|SQL_HOST|ENABLE_IN_MEMORY_DEMO|database is unconfigured|demonstration fallbacks/i;
    for (const locale of ['en', 'ta'] as const) {
      const pt = getMessages(locale).portal;
      const samples = [
        pt.unavailableBanner.title,
        pt.unavailableBanner.body,
        pt.liveBanner.title,
        pt.liveBanner.body,
        pt.unavailableData.noComplaintsDb,
        pt.report.submitDisabledDb,
        pt.report.dbUnavailableBannerTitle,
        pt.report.dbUnavailableBannerBody,
        pt.explorer3d.notices.openBasemapOnlyTitle,
        pt.explorer3d.notices.openBasemapOnlyBody,
        pt.explorer3d.layers.infrastructureEmptyHint,
        pt.explorer3d.featurePanel.verifiedMarkerNote,
      ];
      for (const text of samples) {
        expect(text).not.toMatch(forbidden);
      }
    }
  });

  it('returns expanded readiness flags from /api/v1/health/db without exposing secrets', async () => {
    const env = loadEnv({ NODE_ENV: 'production' });
    const app = createApiApp(env);
    const res = await request(app).get('/api/v1/health/db');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      configured: false,
      reachable: false,
      coreSchemaReady: false,
      complaintsSchemaReady: false,
      infrastructureSchemaReady: false,
      dataImportsSchemaReady: false,
      directorySchemaReady: false,
      appliedMigrationsCount: null,
      diagnosticCode: 'NOT_CONFIGURED',
    });
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toMatch(/SQL_PASSWORD|SQL_HOST|postgres:\/\//i);
    vi.restoreAllMocks();
  });
});

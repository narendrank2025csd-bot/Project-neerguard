import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';

function createTestApp(overrides: Record<string, string> = {}) {
  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    APP_URL: 'http://localhost:3000',
    SQL_HOST: '',
    SQL_DB_NAME: '',
    SQL_USER: '',
    FIREBASE_PROJECT_ID: '',
    GEMINI_API_KEY: '',
    ENABLE_IN_MEMORY_DEMO: 'true',
    ...overrides,
  });
  return createApiApp(env);
}

describe('Stage 15A fail-closed synthetic data isolation', () => {
  it('defaults to fail-closed with zero fabricated supply, announcements, or seeded complaints', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'false' });

    const overviewRes = await request(app).get('/api/v1/public/overview');
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.meta.dataOrigin).toBe('SYSTEM');
    expect(overviewRes.body.data.persistenceMode).toBe('UNCONFIGURED');
    expect(overviewRes.body.data.dataAvailable).toBe(false);
    expect(overviewRes.body.data.totalDistricts).toBe(0);
    expect(overviewRes.body.data.totalSupplyMld).toBeNull();
    expect(overviewRes.body.data.totalTargetMld).toBeNull();
    expect(overviewRes.body.data.averageAttainmentPct).toBeNull();
    expect(overviewRes.body.data.activeAnnouncements).toBe(0);
    expect(overviewRes.body.data.openComplaints).toBe(0);

    const districtsRes = await request(app).get('/api/v1/public/districts');
    expect(districtsRes.status).toBe(200);
    expect(districtsRes.body.meta.dataOrigin).toBe('SYSTEM');
    expect(districtsRes.body.data).toEqual([]);

    const annRes = await request(app).get('/api/v1/public/announcements');
    expect(annRes.status).toBe(200);
    expect(annRes.body.meta.dataOrigin).toBe('SYSTEM');
    expect(annRes.body.data).toEqual([]);

    const submitRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-CHE',
      location: 'Adyar Main Road',
      description: 'Testing fail-closed persistence when PostgreSQL is unconfigured.',
    });
    expect(submitRes.status).toBe(503);
    expect(submitRes.body.error.code).toBe('DATABASE_NOT_CONFIGURED');

    const trackRes = await request(app).get('/api/v1/public/complaints/NG-TN-2026-1001');
    expect(trackRes.status).toBe(503);
    expect(trackRes.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
  });

  it('never enables in-memory demonstration mode when NODE_ENV=production', async () => {
    const app = createTestApp({
      NODE_ENV: 'production',
      ENABLE_IN_MEMORY_DEMO: 'true',
    });

    const archRes = await request(app).get('/api/v1/meta/architecture');
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.capabilities.dataMode).toBe('UNCONFIGURED_FAIL_CLOSED');
    expect(archRes.body.data.capabilities.inMemoryDemoEnabled).toBe(false);

    const overviewRes = await request(app).get('/api/v1/public/overview');
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.persistenceMode).toBe('UNCONFIGURED');
    expect(overviewRes.body.data.totalSupplyMld).toBeNull();
  });
});

describe('/api/v1/public citizen portal API', () => {
  it('GET /api/v1/public/overview returns aggregate water summary tagged SYNTHETIC_DEMO', async () => {
    const app = createTestApp();
    const res = await request(app).get('/api/v1/public/overview');

    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.meta.requestId).toBeTruthy();
    expect(res.body.data.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.totalDistricts).toBe(4);
    expect(res.body.data.totalSupplyMld).toBeGreaterThan(0);
    expect(res.body.data.activeAnnouncements).toBeGreaterThanOrEqual(4);
    expect(res.body.data.openComplaints).toBeGreaterThanOrEqual(2);
    expect(res.body.data.resolvedComplaints).toBeGreaterThanOrEqual(1);
  });

  it('GET /api/v1/public/districts supports availability filtering and search', async () => {
    const app = createTestApp();

    const allRes = await request(app).get('/api/v1/public/districts');
    expect(allRes.status).toBe(200);
    expect(allRes.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(allRes.body.data).toHaveLength(4);

    const searchRes = await request(app).get('/api/v1/public/districts?search=madurai');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].code).toBe('TN-MDU');

    const limitedRes = await request(app).get('/api/v1/public/districts?availability=LIMITED');
    expect(limitedRes.status).toBe(200);
    expect(limitedRes.body.data.length).toBeGreaterThan(0);
    for (const row of limitedRes.body.data) {
      expect(row.availability).toBe('LIMITED');
    }

    const badFilterRes = await request(app).get('/api/v1/public/districts?availability=UNKNOWN');
    expect(badFilterRes.status).toBe(400);
    expect(badFilterRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/public/announcements supports category filtering', async () => {
    const app = createTestApp();

    const allRes = await request(app).get('/api/v1/public/announcements');
    expect(allRes.status).toBe(200);
    expect(allRes.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(allRes.body.data.length).toBeGreaterThanOrEqual(4);

    const filteredRes = await request(app).get(
      '/api/v1/public/announcements?category=CONSERVATION',
    );
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.length).toBeGreaterThan(0);
    for (const ann of filteredRes.body.data) {
      expect(ann.category).toBe('CONSERVATION');
      expect(ann.dataOrigin).toBe('SYNTHETIC_DEMO');
    }

    const badCatRes = await request(app).get('/api/v1/public/announcements?category=INVALID');
    expect(badCatRes.status).toBe(400);
    expect(badCatRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/public/complaints creates a complaint, updates counts, and is trackable', async () => {
    const app = createTestApp();
    const beforeOverview = await request(app).get('/api/v1/public/overview');
    const beforeOpen = beforeOverview.body.data.openComplaints;

    const createRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'PIPE_DAMAGE',
      districtCode: 'TN-CHE',
      location: 'Adyar Second Main Road',
      description: 'Visible hairline crack along distribution main causing continuous seepage.',
      attachmentName: 'pipe-crack.jpg',
      attachmentMimeType: 'image/jpeg',
      attachmentSizeBytes: 245760,
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    const refNumber: string = createRes.body.data.referenceNumber;
    expect(refNumber).toMatch(/^NG-TN-\d{4}-\d{4}$/);
    expect(createRes.body.data.status).toBe('SUBMITTED');
    expect(createRes.body.data.category).toBe('PIPE_DAMAGE');
    expect(createRes.body.data.attachmentName).toBe('pipe-crack.jpg');
    expect(createRes.body.data.updates).toHaveLength(1);

    const afterOverview = await request(app).get('/api/v1/public/overview');
    expect(afterOverview.body.data.openComplaints).toBe(beforeOpen + 1);

    // Case-insensitive reference lookup
    const trackRes = await request(app).get(`/api/v1/public/complaints/${refNumber.toLowerCase()}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(trackRes.body.data.referenceNumber).toBe(refNumber);
    expect(trackRes.body.data.districtCode).toBe('TN-CHE');
  });

  it('POST /api/v1/public/complaints rejects invalid fields and unknown districts', async () => {
    const app = createTestApp();

    const shortRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-CHE',
      location: 'A',
      description: 'short',
    });
    expect(shortRes.status).toBe(400);
    expect(shortRes.body.error.code).toBe('VALIDATION_ERROR');

    const unknownDistRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'LOW_PRESSURE',
      districtCode: 'TN-999',
      location: 'Central Bus Stand',
      description: 'Very low morning pressure reported across multiple adjacent streets.',
    });
    expect(unknownDistRes.status).toBe(400);
    expect(unknownDistRes.body.error.code).toBe('UNKNOWN_DISTRICT');
  });

  it('GET /api/v1/public/complaints/summary matches summary route and excludes PII', async () => {
    const app = createTestApp();
    const res = await request(app).get('/api/v1/public/complaints/summary');

    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.total).toBeGreaterThanOrEqual(3);
    expect(res.body.data.byCategory).toBeDefined();
    expect(Array.isArray(res.body.data.recent)).toBe(true);
    expect(res.body.data.recent.length).toBeGreaterThan(0);

    const first = res.body.data.recent[0];
    expect(first.referenceNumber).toMatch(/^NG-TN-/);
    expect(first).not.toHaveProperty('description');
    expect(first).not.toHaveProperty('phone');
    expect(first).not.toHaveProperty('email');
    expect(first).not.toHaveProperty('citizenName');
  });

  it('GET /api/v1/public/complaints/:reference handles not-found and too-short references', async () => {
    const app = createTestApp();

    const shortRes = await request(app).get('/api/v1/public/complaints/ab');
    expect(shortRes.status).toBe(400);
    expect(shortRes.body.error.code).toBe('VALIDATION_ERROR');

    const missingRes = await request(app).get('/api/v1/public/complaints/NG-TN-2026-9999');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.error.code).toBe('COMPLAINT_NOT_FOUND');

    const seededRes = await request(app).get('/api/v1/public/complaints/NG-TN-2026-1001');
    expect(seededRes.status).toBe(200);
    expect(seededRes.body.data.referenceNumber).toBe('NG-TN-2026-1001');
  });
});

describe('Stage 15B — Public Tamil Nadu location directory & hierarchy validation API', () => {
  it('serves all 38 districts, verified local bodies, coverage gaps, and bilingual search', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'false' });

    // Location directory works cleanly even when PostgreSQL is unconfigured
    const distRes = await request(app).get('/api/v1/public/locations/districts');
    expect(distRes.status).toBe(200);
    expect(distRes.body.data).toHaveLength(38);

    const searchRes = await request(app).get('/api/v1/public/locations/districts?search=mayila');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data[0].code).toBe('TN-MYD');

    const cheBodies = await request(app).get(
      '/api/v1/public/locations/districts/TN-CHE/local-bodies',
    );
    expect(cheBodies.status).toBe(200);
    expect(cheBodies.body.data).toHaveLength(1);
    expect(cheBodies.body.data[0].id).toBe('TN-CORP-CHE');
    expect(cheBodies.body.data[0].urbanRural).toBe('URBAN');

    const cbeRural = await request(app).get(
      '/api/v1/public/locations/districts/TN-CBE/local-bodies?urbanRural=RURAL',
    );
    expect(cbeRural.status).toBe(200);
    expect(cbeRural.body.data).toHaveLength(1);
    expect(cbeRural.body.data[0].id).toBe('TN-DP-CBE');

    const unknownDist = await request(app).get(
      '/api/v1/public/locations/districts/TN-ZZZ/local-bodies',
    );
    expect(unknownDist.status).toBe(404);
    expect(unknownDist.body.error.code).toBe('UNKNOWN_DISTRICT');

    const coverageRes = await request(app).get('/api/v1/public/locations/coverage');
    expect(coverageRes.status).toBe(200);
    expect(coverageRes.body.data.totalVerifiedLocalBodies).toBe(62);
    expect(coverageRes.body.data.missingCoverageSummary.length).toBeGreaterThanOrEqual(5);
  });

  it('accepts complaints for any of the 38 districts with optional manual locality and rejects mismatched local bodies', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'true' });

    const okRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-MYD',
      localBodyId: 'TN-DP-MYD',
      localBodyType: 'DISTRICT_PANCHAYAT',
      urbanRural: 'RURAL',
      manualLocality: 'Sirkazhi Rural Cluster',
      location: 'Main Road near overhead tank',
      description: 'Continuous seepage from feeder valve observed since early morning.',
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.districtCode).toBe('TN-MYD');
    expect(okRes.body.data.localBodyId).toBe('TN-DP-MYD');
    expect(okRes.body.data.urbanRural).toBe('RURAL');
    expect(okRes.body.data.manualLocality).toBe('Sirkazhi Rural Cluster');

    const mismatchRes = await request(app).post('/api/v1/public/complaints').send({
      category: 'LOW_PRESSURE',
      districtCode: 'TN-MDU',
      localBodyId: 'TN-CORP-CHE',
      location: 'Anna Nagar Main Road',
      description: 'Very low pressure across entire street during morning supply window.',
    });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe('LOCAL_BODY_DISTRICT_MISMATCH');
  });

  it('rejects complaint writes with 503 when PostgreSQL is unconfigured without falling back to in-memory', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'false' });
    const res = await request(app).post('/api/v1/public/complaints').send({
      category: 'PIPE_DAMAGE',
      districtCode: 'TN-ARI',
      location: 'Bus Stand Junction',
      description: 'Exposed distribution pipe leaking onto public road near junction.',
    });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_NOT_CONFIGURED');
  });
});

describe('Stage 15D GET /api/v1/public/explorer', () => {
  it('returns 38 districts, honest layer inventory, and zero synthetic markers when unconfigured', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'false' });
    const res = await request(app).get('/api/v1/public/explorer');

    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYSTEM');
    expect(res.body.data.persistenceMode).toBe('UNCONFIGURED');
    expect(res.body.data.totalDistricts).toBe(38);
    expect(res.body.data.districts).toHaveLength(38);
    expect(res.body.data.infrastructureMarkers).toEqual([]);
    expect(res.body.data.mappedInfrastructureCount).toBe(0);
    expect(res.body.data.syntheticMarkersIncluded).toBe(false);
    expect(res.body.data.notice.code).toBe('OPEN_BASEMAP_ONLY_DB_UNCONFIGURED');
    expect(res.body.data.requiredAttributions.join(' ')).toContain('OpenFreeMap');
  });

  it('clearly tags SYNTHETIC_DEMO markers when non-production demo mode is explicitly enabled', async () => {
    const app = createTestApp({ ENABLE_IN_MEMORY_DEMO: 'true' });
    const res = await request(app).get('/api/v1/public/explorer');

    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.persistenceMode).toBe('IN_MEMORY_DEMO');
    expect(res.body.data.syntheticMarkersIncluded).toBe(true);
    expect(res.body.data.infrastructureMarkers.length).toBeGreaterThan(0);
    expect(res.body.data.notice.code).toBe('DEMO_MARKERS_INCLUDED');
    for (const marker of res.body.data.infrastructureMarkers) {
      expect(marker.isSyntheticDemo).toBe(true);
      expect(marker.dataSource).toBe('SYNTHETIC_DEMO');
      expect(Number.isFinite(marker.lat)).toBe(true);
      expect(Number.isFinite(marker.lng)).toBe(true);
    }
  });
});



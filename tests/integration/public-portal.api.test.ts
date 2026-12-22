import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';

function createTestApp() {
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
  return createApiApp(env);
}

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
    expect(unknownDistRes.body.error.code).toBe('VALIDATION_ERROR');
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

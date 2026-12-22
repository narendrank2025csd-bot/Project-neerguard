import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';

describe('/api/v1 foundation endpoints', () => {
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

  it('GET /api/v1/health returns ok envelope with requestId header', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.apiVersion).toBe('v1');
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
  });

  it('GET /api/v1/meta/architecture exposes capability flags with zero secrets', async () => {
    const res = await request(app).get('/api/v1/meta/architecture');
    expect(res.status).toBe(200);
    expect(res.body.data.currentStage).toBe(9);
    expect(res.body.data.capabilities.databaseConfigured).toBe(false);
    expect(res.body.data.capabilities.firebaseAuthConfigured).toBe(false);
    expect(res.body.data.capabilities.geminiConfigured).toBe(false);
    expect(res.body.data.capabilities.dataMode).toBe('UNCONFIGURED_FAIL_CLOSED');
    expect(res.body.data.capabilities.inMemoryDemoEnabled).toBe(false);
    expect(res.body.data.provenancePolicy.origins).toEqual([
      'SYNTHETIC_DEMO',
      'MANUAL_ENTRY',
      'IMPORTED_OPERATIONAL',
      'SENSOR_IOT',
    ]);
    expect(JSON.stringify(res.body)).not.toContain('GEMINI_API_KEY');
    expect(JSON.stringify(res.body)).not.toContain('SQL_PASSWORD');

    const adminDataModeRes = await request(app).get('/api/v1/admin/system/data-mode');
    expect(adminDataModeRes.status).toBe(401);
  });

  it('returns structured 404 JSON for unknown /api/* paths', async () => {
    const res = await request(app).get('/api/v1/non-existent');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('returns sanitized 400 INVALID_JSON on malformed request bodies', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

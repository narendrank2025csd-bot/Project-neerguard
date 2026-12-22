import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';
import {
  CITIZEN_GIS_LAYER_IDS,
  CITIZEN_GIS_LAYERS,
} from '../../shared/gis-explorer.ts';
import {
  GOVERNMENT_DATA_PROVIDERS,
  GOVERNMENT_PROVIDER_CATEGORIES,
} from '../../shared/government-data-providers.ts';

function makeApp(demo: boolean) {
  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '3000',
    SQL_HOST: '',
    SQL_DB_NAME: '',
    SQL_USER: '',
    FIREBASE_PROJECT_ID: '',
    ENABLE_IN_MEMORY_DEMO: demo ? 'true' : 'false',
  });
  return createApiApp(env);
}

describe('Stage 15E: Government data provider architecture & 14-layer GIS catalog', () => {
  it('defines all 7 required government provider categories without invented API endpoints', () => {
    expect(GOVERNMENT_DATA_PROVIDERS).toHaveLength(7);
    const categories = new Set(GOVERNMENT_DATA_PROVIDERS.map((p) => p.category));
    for (const cat of GOVERNMENT_PROVIDER_CATEGORIES) {
      expect(categories.has(cat)).toBe(true);
    }

    for (const provider of GOVERNMENT_DATA_PROVIDERS) {
      expect(provider.officialSourceUrl).toMatch(/^https:\/\//);
      expect(provider.importHistory).toEqual([]);
      if (!provider.connected) {
        expect(provider.endpointUrl).toBeNull();
      }
    }
  });

  it('defines all 14 citizen interactive GIS layers with honest availability classifications', () => {
    expect(CITIZEN_GIS_LAYERS).toHaveLength(14);
    expect(new Set(CITIZEN_GIS_LAYERS.map((l) => l.id))).toEqual(new Set(CITIZEN_GIS_LAYER_IDS));

    const osmLive = CITIZEN_GIS_LAYERS.filter(
      (l) => l.defaultAvailability === 'LIVE_OPEN_BASEMAP',
    ).map((l) => l.id);
    expect(osmLive).toContain('rivers_waterways');
    expect(osmLive).toContain('lakes_ponds');

    const pending = CITIZEN_GIS_LAYERS.filter(
      (l) => l.defaultAvailability === 'PENDING_OFFICIAL_IMPORT',
    ).map((l) => l.id);
    expect(pending).toContain('groundwater_monitoring');
    expect(pending).toContain('wards_localities');
    expect(pending).toContain('village_panchayats');
  });

  it('exposes GET /api/v1/public/data-providers honestly reporting government DB not connected', async () => {
    const app = makeApp(false);
    const res = await request(app).get('/api/v1/public/data-providers');
    expect(res.status).toBe(200);
    expect(res.body.data.governmentDatabaseConnected).toBe(false);
    expect(res.body.data.totalProviders).toBe(7);
    expect(res.body.data.activeOpenDataProviders).toBe(1);
    expect(res.body.data.providers).toHaveLength(7);
  });

  it('exposes GET /api/v1/public/districts/:code/profile with zero fabricated data in unconfigured mode', async () => {
    const app = makeApp(false);

    const res = await request(app).get('/api/v1/public/districts/TN-MDU/profile');
    expect(res.status).toBe(200);
    expect(res.body.data.district.code).toBe('TN-MDU');
    expect(res.body.data.district.nameEn).toBe('Madurai');
    expect(res.body.data.administrativeDetails.urbanLocalBodiesCount).toBe(1);
    expect(res.body.data.administrativeDetails.ruralLocalBodiesCount).toBe(1);
    expect(res.body.data.waterResources.status).toBe('PENDING_OFFICIAL_INTEGRATION');
    expect(res.body.data.infrastructure.totalCount).toBe(0);
    expect(res.body.data.supplyInformation.status).toBe('PENDING_OFFICIAL_INTEGRATION');
    expect(res.body.data.groundwaterReports.status).toBe('PENDING_OFFICIAL_INTEGRATION');
    expect(res.body.data.announcements).toEqual([]);

    const badRes = await request(app).get('/api/v1/public/districts/INVALID/profile');
    expect(badRes.status).toBe(404);
    expect(badRes.body.error.code).toBe('UNKNOWN_DISTRICT');
  });

  it('tags SYNTHETIC_DEMO clearly in district profile when non-production demo mode is enabled', async () => {
    const app = makeApp(true);
    const res = await request(app).get('/api/v1/public/districts/TN-CHE/profile');
    expect(res.status).toBe(200);
    expect(res.body.meta.dataOrigin).toBe('SYNTHETIC_DEMO');
    expect(res.body.data.infrastructure.syntheticDemoIncluded).toBe(true);
    expect(res.body.data.infrastructure.totalCount).toBeGreaterThan(0);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXPLORER_BASEMAP_IDS,
  EXPLORER_LAYER_INVENTORY,
  EXPLORER_REQUIRED_ATTRIBUTIONS,
  OPENFREEMAP_BASEMAP_STYLES,
  TERRARIUM_DEM_SOURCE,
  TN_DISTRICT_NAV_ANCHORS,
  TN_EXPLORER_CAMERA_PRESETS,
  TN_EXPLORER_INITIAL_CAMERA,
} from '../../shared/gis-explorer.ts';
import { getAllAdminDistricts } from '../../shared/tn-admin-directory.ts';
import { createApiApp } from '../../server/app.ts';
import { loadEnv } from '../../server/config/env.ts';

describe('Stage 15D: GIS Explorer shared config, inventory, and CSP', () => {
  it('uses only free open-source vector basemaps and AWS Terrarium DEM with zero paid keys', () => {
    expect(EXPLORER_BASEMAP_IDS).toEqual(['liberty', 'positron']);
    for (const id of EXPLORER_BASEMAP_IDS) {
      const cfg = OPENFREEMAP_BASEMAP_STYLES[id];
      expect(cfg.styleUrl).toMatch(/^https:\/\/tiles\.openfreemap\.org\/styles\//);
      expect(cfg.styleUrl).not.toMatch(/key=|token=|mapbox|googleapis/i);
      expect(cfg.attribution).toContain('OpenFreeMap');
      expect(cfg.attribution).toContain('OpenStreetMap');
    }

    expect(TERRARIUM_DEM_SOURCE.encoding).toBe('terrarium');
    expect(TERRARIUM_DEM_SOURCE.tiles[0]).toContain('elevation-tiles-prod/terrarium');
    expect(TERRARIUM_DEM_SOURCE.tiles[0]).not.toMatch(/key=|token=/i);
    expect(EXPLORER_REQUIRED_ATTRIBUTIONS.join(' ')).toContain('AWS Open Data');
  });

  it('keeps Tamil Nadu initial camera and all 38 district nav anchors inside South India bounds', () => {
    const [[minLng, minLat], [maxLng, maxLat]] = TN_EXPLORER_INITIAL_CAMERA.maxBounds;
    const [initLng, initLat] = TN_EXPLORER_INITIAL_CAMERA.center;
    expect(initLng).toBeGreaterThanOrEqual(minLng);
    expect(initLng).toBeLessThanOrEqual(maxLng);
    expect(initLat).toBeGreaterThanOrEqual(minLat);
    expect(initLat).toBeLessThanOrEqual(maxLat);

    for (const preset of TN_EXPLORER_CAMERA_PRESETS) {
      const [lng, lat] = preset.center;
      expect(lng).toBeGreaterThanOrEqual(minLng);
      expect(lng).toBeLessThanOrEqual(maxLng);
      expect(lat).toBeGreaterThanOrEqual(minLat);
      expect(lat).toBeLessThanOrEqual(maxLat);
    }

    const districts = getAllAdminDistricts();
    expect(districts).toHaveLength(38);
    for (const d of districts) {
      // Directory coordinates remain intentionally null (zero fabricated centroids)
      expect(d.centerLat).toBeNull();
      expect(d.centerLng).toBeNull();
      const anchor = TN_DISTRICT_NAV_ANCHORS[d.code];
      expect(anchor, `Missing nav anchor for ${d.code}`).toBeDefined();
      const [lng, lat] = anchor!;
      expect(lng).toBeGreaterThan(76.0);
      expect(lng).toBeLessThan(80.6);
      expect(lat).toBeGreaterThan(8.0);
      expect(lat).toBeLessThan(13.6);
    }
  });

  it('honestly documents verified, pending, restricted, and unavailable GIS resources', () => {
    const statuses = new Set(EXPLORER_LAYER_INVENTORY.map((l) => l.status));
    expect(statuses.has('VERIFIED_LIVE')).toBe(true);
    expect(statuses.has('PENDING_LIVE_VERIFICATION')).toBe(true);
    expect(statuses.has('RESTRICTED_MANUAL')).toBe(true);
    expect(statuses.has('UNAVAILABLE_LICENSE_REVIEW')).toBe(true);

    const inventoryPath = path.resolve(process.cwd(), 'docs/GIS_RESOURCE_INVENTORY.md');
    expect(fs.existsSync(inventoryPath)).toBe(true);
    const md = fs.readFileSync(inventoryPath, 'utf8');
    expect(md).toContain('tngis.tn.gov.in');
    expect(md).toContain('onlinemaps.surveyofindia.gov.in');
    expect(md).toContain('indiawris.gov.in');
    expect(md).toContain('cwc.gov.in');
    expect(md).toContain('openstreetmap.org');
    expect(md).toContain('UNAVAILABLE_LICENSE_REVIEW');
  });

  it('permits MapLibre workers, OpenFreeMap, and AWS Terrarium tiles in production Helmet CSP', async () => {
    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      PORT: '3000',
      ENABLE_IN_MEMORY_DEMO: 'false',
    });
    const app = createApiApp(prodEnv);
    const server = app.listen(0);
    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      const csp = res.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("worker-src 'self' blob:");
      expect(csp).toContain('https://tiles.openfreemap.org');
      expect(csp).toContain('https://s3.amazonaws.com');
    } finally {
      server.close();
    }
  });
});

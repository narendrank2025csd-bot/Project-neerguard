import fs from 'node:fs';
import path from 'node:path';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { validateImportRow, type RowValidationContext } from '../../shared/data-imports.ts';
import {
  findVerifiedNwdpDataset,
  mapGovernmentDistrictToTnCode,
  NWDP_ALLOWED_ORIGIN,
  NWDP_VERIFIED_TAMIL_NADU_DATASETS,
  parseNwdpTimestamp,
  transformNwdpRecordToNormalizedRow,
} from '../../shared/government-data-providers.ts';
import { wrapDatabaseError } from '../../server/db/errors.ts';
import * as dataImportsSchema from '../../server/db/schema/data-imports.ts';
import * as rootSchema from '../../server/db/schema/index.ts';
import { NwdpCkanService } from '../../server/services/nwdp-ckan.service.ts';

const MIGRATION_0014_PATH = path.resolve(
  process.cwd(),
  'server/db/migrations/0014_government_source_registry.sql',
);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Phase 6 — Government Source Registry schema & immutability', () => {
  it('defines additive non-destructive migration 0014 with append-only sync run trigger and grants', () => {
    expect(fs.existsSync(MIGRATION_0014_PATH)).toBe(true);
    const sql = fs.readFileSync(MIGRATION_0014_PATH, 'utf8');
    const executableSql = sql
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');

    expect(executableSql).not.toMatch(/^\s*(DROP\s+TABLE|TRUNCATE\s+|DELETE\s+FROM)/im);
    expect(sql).toContain('WATER_RESOURCE_OBSERVATIONS');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS government_data_sources');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS government_source_sync_runs');
    expect(sql).toContain('government_source_sync_runs is append-only');
    expect(sql).toContain('prevent_gov_sync_run_mutation');
    expect(sql).toContain('REVOKE UPDATE, DELETE, TRUNCATE ON government_source_sync_runs FROM neerguard_app');
  });

  it('exports government_data_sources and government_source_sync_runs in Drizzle schema', () => {
    expect(getTableName(dataImportsSchema.governmentDataSources)).toBe('government_data_sources');
    expect(getTableName(dataImportsSchema.governmentSourceSyncRuns)).toBe(
      'government_source_sync_runs',
    );
    expect(rootSchema.governmentDataSources).toBe(dataImportsSchema.governmentDataSources);
    expect(rootSchema.governmentSourceSyncRuns).toBe(dataImportsSchema.governmentSourceSyncRuns);
  });

  it('classifies government_source_sync_runs mutation errors as AUDIT_IMMUTABLE', () => {
    const wrapped = wrapDatabaseError(
      new Error('government_source_sync_runs is append-only; UPDATE and DELETE are forbidden'),
      'update sync run',
    );
    expect(wrapped.code).toBe('AUDIT_IMMUTABLE');
  });
});

describe('Phase 6 — District mapping, timestamp parsing & NWDP normalization', () => {
  it('maps official agency spelling variants to canonical TN district codes and returns null for unknown values', () => {
    expect(mapGovernmentDistrictToTnCode('Chennai')).toBe('TN-CHE');
    expect(mapGovernmentDistrictToTnCode('Thiruvannamalai')).toBe('TN-TVM');
    expect(mapGovernmentDistrictToTnCode('Tiruvannamalai District')).toBe('TN-TVM');
    expect(mapGovernmentDistrictToTnCode('Tuticorin')).toBe('TN-TUT');
    expect(mapGovernmentDistrictToTnCode('Thoothukkudi')).toBe('TN-TUT');
    expect(mapGovernmentDistrictToTnCode('Tiruchirapalli')).toBe('TN-TRY');
    expect(mapGovernmentDistrictToTnCode('Trichy')).toBe('TN-TRY');
    expect(mapGovernmentDistrictToTnCode('Kancheepuram')).toBe('TN-KPM');
    expect(mapGovernmentDistrictToTnCode('The Nilgiris')).toBe('TN-NLG');
    expect(mapGovernmentDistrictToTnCode('Chengalpet')).toBe('TN-CGL');
    expect(mapGovernmentDistrictToTnCode('Villupuram')).toBe('TN-VPM');
    expect(mapGovernmentDistrictToTnCode('Unknown State District')).toBeNull();
    expect(mapGovernmentDistrictToTnCode('-')).toBeNull();
    expect(mapGovernmentDistrictToTnCode('')).toBeNull();
  });

  it('parses NWDP DD-MM-YYYY HH:mm, DD-MM-YYYY, and ISO-8601 timestamps accurately', () => {
    expect(parseNwdpTimestamp('15-03-2025 06:30')).toBe('2025-03-15T06:30:00.000Z');
    expect(parseNwdpTimestamp('01-12-2024')).toBe('2024-12-01T00:00:00.000Z');
    expect(parseNwdpTimestamp('2025-01-10T12:00:00Z')).toBe('2025-01-10T12:00:00.000Z');
    expect(parseNwdpTimestamp('not-a-date')).toBeNull();
    expect(parseNwdpTimestamp('')).toBeNull();
  });

  it('normalizes real NWDP dataset shapes across groundwater, quality, river level, and discharge', () => {
    const gwMonthly = findVerifiedNwdpDataset('tn-gw-telemetry-monthly')!;
    const gwRow = transformNwdpRecordToNormalizedRow(
      {
        _id: 11,
        'Station Code': 'TN001',
        'Station Name': 'Adyar Piezometer',
        Agency: 'Tamil Nadu SW GW',
        District: 'Chennai',
        Latitude: '13.0067',
        Longitude: '80.2571',
        'Data Acquisition Time': '12-02-2025 00:00',
        'Ground Water Level': '6.45',
      },
      gwMonthly,
      0,
    );
    expect(gwRow.valid).toBe(true);
    expect(gwRow.districtCode).toBe('TN-CHE');
    expect(gwRow.assetRef).toBe('NWDP-GW-TN001');
    expect(gwRow.dataOrigin).toBe('IMPORTED_UNVERIFIED');
    expect(gwRow.sourceReference).toBe(`NWDP:${gwMonthly.ckanResourceId}#11`);

    // 6-hourly telemetry negative depth normalization
    const gw6h = findVerifiedNwdpDataset('tn-gw-telemetry-6hourly')!;
    const negRow = transformNwdpRecordToNormalizedRow(
      {
        _id: 22,
        Station: 'Pollachi Station',
        Agency: 'Tamil Nadu SW GW',
        District: 'Coimbatore',
        Latitude: '10.66',
        Longitude: '77.01',
        'Data Acquisition Time': '15-03-2025 06:00',
        'Groundwater Level Telemetry 6 Hourly (meter)': '-1.46',
      },
      gw6h,
      1,
    );
    expect(negRow.valid).toBe(true);
    expect(negRow.value).toBe(1.46);
    expect(negRow.rawValue).toBe('-1.46');

    // Groundwater quality TDS
    const gwQual = findVerifiedNwdpDataset('tn-gw-quality-half-yearly')!;
    const qualRow = transformNwdpRecordToNormalizedRow(
      {
        _id: 33,
        'Station Code': 'GWQ-44',
        'Station Name': 'Thoothukudi Bore',
        'Agency Name': 'Tamil Nadu SW GW',
        District: 'Tuticorin',
        Latitude: '8.76',
        Longitude: '78.13',
        'Sample Collection Date': '20-01-2025',
        'Total Dissolved Solids (TDS)': '520',
      },
      gwQual,
      2,
    );
    expect(qualRow.valid).toBe(true);
    expect(qualRow.districtCode).toBe('TN-TUT');
    expect(qualRow.measurementType).toBe('WATER_QUALITY_TDS');

    // Invalid coordinates & non-numeric measurement flagged
    const badRow = transformNwdpRecordToNormalizedRow(
      {
        _id: 44,
        'Station Name': 'Bad Station',
        District: 'UnknownPlace',
        Latitude: '28.61',
        Longitude: '77.20',
        'Data Acquisition Time': 'invalid-time',
        'Manual Daily River Water Discharge (m3/sec)': 'N/A',
      },
      findVerifiedNwdpDataset('tn-river-discharge-manual-daily')!,
      3,
    );
    expect(badRow.valid).toBe(false);
    expect(badRow.districtCode).toBeNull();
    expect(badRow.lat).toBeNull();
    expect(badRow.observedAt).toBeNull();
    expect(badRow.value).toBeNull();
    expect(badRow.issues.length).toBeGreaterThanOrEqual(4);
  });

  it('reuses validateMeasurementCompatibility in WATER_RESOURCE_OBSERVATIONS row validation', () => {
    const ctx: RowValidationContext = {
      datasetCategory: 'WATER_RESOURCE_OBSERVATIONS',
      sourceClassification: 'IMPORTED_UNVERIFIED',
      knownDistrictCodes: new Set(['TN-CHE']),
      existingAssets: new Map([
        ['TN-CHE-GW-01', { category: 'GROUNDWATER_STATION', dataSource: 'IMPORTED_UNVERIFIED', capacityMcm: null }],
        ['TN-CHE-GW-02', { category: 'GROUNDWATER_STATION', dataSource: 'IMPORTED_UNVERIFIED', capacityMcm: null }],
        ['TN-CHE-GW-03', { category: 'GROUNDWATER_STATION', dataSource: 'IMPORTED_UNVERIFIED', capacityMcm: null }],
      ]),
      seenAssetRefsInBatch: new Set(),
      scopedDistrictCodes: new Set(['TN-CHE']),
    };

    const okRow = validateImportRow(
      {
        assetRef: 'TN-CHE-GW-01',
        measurementType: 'GROUNDWATER_DEPTH',
        value: '8.4',
        unit: 'm bgl',
        observedAt: '2025-03-01T00:00:00.000Z',
        sourceProvider: 'TN SW GW',
        sourceReference: 'NWDP:test#1',
        collectionMethod: 'API_SYNC',
      },
      ctx,
    );
    const badUnitRow = validateImportRow(
      {
        assetRef: 'TN-CHE-GW-02',
        measurementType: 'GROUNDWATER_DEPTH',
        value: '12',
        unit: 'pH',
        observedAt: '2025-03-01T00:00:00.000Z',
        sourceProvider: 'TN SW GW',
        sourceReference: 'NWDP:test#2',
        collectionMethod: 'API_SYNC',
      },
      ctx,
    );
    const badRangeRow = validateImportRow(
      {
        assetRef: 'TN-CHE-GW-03',
        measurementType: 'WATER_QUALITY_PH',
        value: '19',
        unit: 'pH',
        observedAt: '2025-03-01T00:00:00.000Z',
        sourceProvider: 'TN SW GW',
        sourceReference: 'NWDP:test#3',
        collectionMethod: 'API_SYNC',
      },
      ctx,
    );

    expect(okRow.validationStatus).toBe('VALID');
    expect(badUnitRow.validationStatus).toBe('INVALID');
    expect(badRangeRow.validationStatus).toBe('INVALID');
  });
});

describe('Phase 6 — NwdpCkanService allowlist, error handling & CSV generation', () => {
  it('contains 6 verified Tamil Nadu datasets in catalog', () => {
    expect(NWDP_VERIFIED_TAMIL_NADU_DATASETS).toHaveLength(6);
    for (const d of NWDP_VERIFIED_TAMIL_NADU_DATASETS) {
      expect(d.verifiedRecordCount).toBeGreaterThan(0);
      expect(d.ckanResourceId).toMatch(/^[0-9a-f-]{36}$/i);
    }
  });

  it('calls only the allowlisted NWDP origin with redirect: error and handles discover/inspect/preview', async () => {
    const calls: Array<{ url: string; redirect?: RequestRedirect }> = [];
    const mockFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const urlStr = input.toString();
      calls.push({ url: urlStr, redirect: init?.redirect });
      expect(urlStr.startsWith(NWDP_ALLOWED_ORIGIN)).toBe(true);
      expect(init?.redirect).toBe('error');

      if (urlStr.includes('/package_search')) {
        return jsonResponse({
          success: true,
          result: {
            count: 1,
            results: [
              {
                id: 'pkg-1',
                name: 'river-water-level-tamil-nadu',
                title: 'River Water Level TN',
                organization: { title: 'TN SW GW' },
                license_title: 'Other (Open)',
                resources: [{ id: 'res-1', format: 'CSV', datastore_active: true }],
              },
            ],
          },
        });
      }
      if (urlStr.includes('/package_show')) {
        return jsonResponse({
          success: true,
          result: {
            id: 'pkg-1',
            name: 'river-water-level-tamil-nadu',
            title: 'River Water Level TN',
            resources: [{ id: 'res-1', name: 'Main CSV', format: 'csv', datastore_active: true }],
          },
        });
      }
      return jsonResponse({
        success: true,
        result: {
          total: 20,
          records: [
            {
              _id: 1,
              Station: 'Grand Anicut',
              Agency: 'Tamil Nadu SW GW',
              District: 'Thanjavur',
              Latitude: '10.831',
              Longitude: '78.818',
              'Data Acquisition Time': '15-03-2025 08:00',
              'Manual Daily River Water Discharge (m3/sec)': '42.5',
            },
          ],
        },
      });
    });

    const service = new NwdpCkanService(mockFetch);
    const discovered = await service.discoverDatasets('Tamil Nadu', 10);
    expect(discovered.datasets).toHaveLength(1);
    expect(discovered.datasets[0]?.datastoreActiveCount).toBe(1);

    const inspected = await service.inspectDataset('river-water-level-tamil-nadu');
    expect(inspected.resources[0]?.format).toBe('CSV');

    const preview = await service.fetchPreview({
      datasetKey: 'tn-river-discharge-manual-daily',
      limit: 5,
    });
    expect(preview.validCount).toBe(1);
    expect(preview.invalidCount).toBe(0);
    expect(preview.rows[0]?.districtCode).toBe('TN-TNJ');

    const csv = service.buildWaterObservationsCsv(preview);
    expect(csv).toContain('assetRef,measurementType,value,unit,observedAt,sourceProvider,sourceReference,collectionMethod');
    expect(csv).toContain('API_SYNC');
    expect(csv).toContain('NWDP-RD-GRAND-ANICUT');
    expect(calls.length).toBe(3);
  });

  it('rejects non-allowlisted dataset keys, invalid dataset IDs, non-200 HTTP, non-JSON, and timeouts', async () => {
    const okService = new NwdpCkanService(async () => jsonResponse({ success: true, result: {} }));
    await expect(okService.fetchPreview({ datasetKey: 'unlisted-dataset' })).rejects.toMatchObject({
      statusCode: 404,
      code: 'NWDP_DATASET_NOT_ALLOWLISTED',
    });
    await expect(okService.inspectDataset('../etc/passwd')).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_DATASET_ID',
    });

    const failHttp = new NwdpCkanService(async () => jsonResponse({ error: 'down' }, 503));
    await expect(failHttp.discoverDatasets('Tamil Nadu')).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_UNAVAILABLE',
    });

    const badJson = new NwdpCkanService(
      async () => new Response('<html>502 Bad Gateway</html>', { status: 200 }),
    );
    await expect(badJson.discoverDatasets('Tamil Nadu')).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_JSON',
    });

    const timeoutService = new NwdpCkanService(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    });
    await expect(timeoutService.discoverDatasets('Tamil Nadu')).rejects.toMatchObject({
      statusCode: 504,
      code: 'UPSTREAM_TIMEOUT',
    });
  });
});

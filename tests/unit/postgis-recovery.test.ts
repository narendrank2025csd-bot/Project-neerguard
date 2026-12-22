import { describe, expect, it, vi } from 'vitest';
import type { NeerguardDatabase } from '../../server/db/index.ts';
import { createDatabaseGeographicStore } from '../../server/db/repositories/geographic.repository.ts';
import { GeographicIntelligenceService } from '../../server/services/geographic-intelligence.service.ts';
import type { AccessScope } from '../../shared/permissions.ts';

const STATEWIDE_SCOPE: AccessScope = {
  hasStatewideRead: true,
  districtIds: [],
  zoneIds: [],
};

const ALL_GEO_TABLES = [
  { table_name: 'districts' },
  { table_name: 'distribution_zones' },
  { table_name: 'pipeline_segments' },
  { table_name: 'infrastructure_assets' },
  { table_name: 'flow_meters' },
];

function makeError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function makeSelectChain(onExecute: () => Promise<unknown[]>) {
  const chain = {
    from() {
      return chain;
    },
    innerJoin() {
      return chain;
    },
    where() {
      return chain;
    },
    orderBy() {
      return chain;
    },
    groupBy() {
      return onExecute();
    },
    limit() {
      return onExecute();
    },
  };
  return chain;
}

describe('PostGIS capability recovery (Stage 9 Issue 4)', () => {
  it('distinguishes POSTGIS_READY, POSTGIS_UNAVAILABLE, and partial POSTGIS_SCHEMA_MISSING', async () => {
    // 1. Ready
    const readyDb = {
      execute: vi.fn(async (q: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(q);
        if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
        if (text.includes('information_schema.columns')) return { rows: ALL_GEO_TABLES };
        return { rows: [] };
      }),
      select: vi.fn(() => makeSelectChain(async () => [])),
    } as unknown as NeerguardDatabase;

    const readyStore = createDatabaseGeographicStore(() => readyDb);
    const readyStatus = await readyStore.detectSpatialEngine();
    expect(readyStatus.mode).toBe('POSTGIS');
    expect(readyStatus.health).toBe('POSTGIS_READY');
    expect(readyStatus.postgisInstalled).toBe(true);
    expect(readyStatus.degraded).toBe(false);

    // 2. Extension unavailable
    const missingExtDb = {
      execute: vi.fn(async () => ({ rows: [] })),
      select: vi.fn(() => makeSelectChain(async () => [])),
    } as unknown as NeerguardDatabase;

    const missingExtStore = createDatabaseGeographicStore(() => missingExtDb);
    const missingExtStatus = await missingExtStore.detectSpatialEngine();
    expect(missingExtStatus.mode).toBe('FALLBACK_GEOJSON');
    expect(missingExtStatus.health).toBe('POSTGIS_UNAVAILABLE');
    expect(missingExtStatus.postgisInstalled).toBe(false);
    expect(missingExtStatus.degraded).toBe(false);
    expect(missingExtStatus.fallbackReason).toBeTruthy();

    // 3. Extension installed but 0 geom columns -> FALLBACK_GEOJSON + POSTGIS_SCHEMA_MISSING
    const zeroGeomDb = {
      execute: vi.fn(async (q: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(q);
        if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
        if (text.includes('information_schema.columns')) return { rows: [] };
        return { rows: [] };
      }),
      select: vi.fn(() => makeSelectChain(async () => [])),
    } as unknown as NeerguardDatabase;

    const zeroGeomStore = createDatabaseGeographicStore(() => zeroGeomDb);
    const zeroGeomStatus = await zeroGeomStore.detectSpatialEngine();
    expect(zeroGeomStatus.mode).toBe('FALLBACK_GEOJSON');
    expect(zeroGeomStatus.health).toBe('POSTGIS_SCHEMA_MISSING');
    expect(zeroGeomStatus.postgisInstalled).toBe(true);
    expect(zeroGeomStatus.degraded).toBe(true);

    // 4. Partial geometry schema (2 of 5 tables have geom column) -> POSTGIS + degraded + missing tables listed
    const partialDb = {
      execute: vi.fn(async (q: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(q);
        if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
        if (text.includes('information_schema.columns')) {
          return {
            rows: [{ table_name: 'districts' }, { table_name: 'distribution_zones' }],
          };
        }
        return { rows: [] };
      }),
      select: vi.fn(() => makeSelectChain(async () => [])),
    } as unknown as NeerguardDatabase;

    const partialStore = createDatabaseGeographicStore(() => partialDb);
    const partialStatus = await partialStore.detectSpatialEngine();
    expect(partialStatus.mode).toBe('POSTGIS');
    expect(partialStatus.health).toBe('POSTGIS_SCHEMA_MISSING');
    expect(partialStatus.postgisInstalled).toBe(true);
    expect(partialStatus.degraded).toBe(true);
    expect(partialStatus.fallbackReason).toContain('pipeline_segments');
  });

  it('reports DETECTION_ERROR on transient DB failures and recovers automatically after TTL', async () => {
    let clock = 1_000_000;
    let dbHealthy = false;
    const executeSpy = vi.fn(async (q: { queryChunks?: unknown[] }) => {
      if (!dbHealthy) {
        throw makeError('ECONNRESET', 'Connection reset by peer');
      }
      const text = JSON.stringify(q);
      if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
      if (text.includes('information_schema.columns')) return { rows: ALL_GEO_TABLES };
      return { rows: [] };
    });

    const db = {
      execute: executeSpy,
      select: vi.fn(() => makeSelectChain(async () => [])),
    } as unknown as NeerguardDatabase;

    const store = createDatabaseGeographicStore(() => db, {
      now: () => clock,
      errorRetryTtlMs: 2_000,
      readyCacheTtlMs: 60_000,
    });

    const first = await store.detectSpatialEngine();
    expect(first.mode).toBe('FALLBACK_GEOJSON');
    expect(first.health).toBe('DETECTION_ERROR');
    expect(first.degraded).toBe(true);
    expect(first.fallbackReason?.toLowerCase()).toContain('connection');

    // Still inside errorRetryTtlMs — serves cached DETECTION_ERROR without hammering DB
    clock += 1_000;
    const duringCooldown = await store.detectSpatialEngine();
    expect(duringCooldown.health).toBe('DETECTION_ERROR');
    expect(executeSpy).toHaveBeenCalledTimes(1);

    // Past TTL and DB is healthy again — recovers automatically to POSTGIS_READY
    dbHealthy = true;
    clock += 1_500;
    const recovered = await store.detectSpatialEngine();
    expect(recovered.mode).toBe('POSTGIS');
    expect(recovered.health).toBe('POSTGIS_READY');
    expect(recovered.postgisInstalled).toBe(true);
    expect(recovered.degraded).toBe(false);
  });

  it('retries once in bounded GeoJSON fallback mode on mid-flight PostGIS error and reports degraded status truthfully', async () => {
    let selectCalls = 0;
    const db = {
      execute: vi.fn(async (q: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(q);
        if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
        if (text.includes('information_schema.columns')) return { rows: ALL_GEO_TABLES };
        return { rows: [] };
      }),
      select: vi.fn(() => {
        const chain = {
          from() {
            return chain;
          },
          innerJoin() {
            return chain;
          },
          where() {
            return chain;
          },
          orderBy() {
            return chain;
          },
          groupBy() {
            return Promise.resolve([]);
          },
          limit() {
            selectCalls += 1;
            if (selectCalls === 1) {
              return Promise.reject(
                makeError('42883', 'function st_intersects(geometry, geometry) does not exist'),
              );
            }
            return Promise.resolve([]);
          },
        };
        return chain;
      }),
    } as unknown as NeerguardDatabase;

    const store = createDatabaseGeographicStore(() => db);
    const service = new GeographicIntelligenceService(store);

    const res = await service.getDistricts(STATEWIDE_SCOPE, { limit: 10 });
    expect(selectCalls).toBe(2);
    expect(res.items).toEqual([]);
    // Truthfully reports fallback/degraded state instead of claiming POSTGIS
    expect(res.spatialEngine.mode).toBe('FALLBACK_GEOJSON');
    expect(res.spatialEngine.degraded).toBe(true);
    expect(res.spatialEngine.health).toBe('DETECTION_ERROR');
  });

  it('invalidates cache and re-throws on connection interruption during query', async () => {
    const executeSpy = vi.fn(async (q: { queryChunks?: unknown[] }) => {
      const text = JSON.stringify(q);
      if (text.includes('pg_extension')) return { rows: [{ extversion: '3.4.2' }] };
      if (text.includes('information_schema.columns')) return { rows: ALL_GEO_TABLES };
      return { rows: [] };
    });

    const db = {
      execute: executeSpy,
      select: vi.fn(() =>
        makeSelectChain(async () => {
          throw makeError('57P03', 'the database system is starting up');
        }),
      ),
    } as unknown as NeerguardDatabase;

    const store = createDatabaseGeographicStore(() => db);
    await expect(store.loadDistricts(STATEWIDE_SCOPE, { limit: 10 })).rejects.toThrow();

    // Next detection call must re-probe rather than trusting the pre-interruption READY cache
    const callsBefore = executeSpy.mock.calls.length;
    await store.detectSpatialEngine();
    expect(executeSpy.mock.calls.length).toBeGreaterThan(callsBefore);

    // Explicit resetCapabilitiesCache also forces a fresh probe
    const callsBeforeReset = executeSpy.mock.calls.length;
    store.resetCapabilitiesCache?.();
    await store.detectSpatialEngine();
    expect(executeSpy.mock.calls.length).toBeGreaterThan(callsBeforeReset);
  });
});

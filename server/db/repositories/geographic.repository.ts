import { and, asc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { DataOrigin } from '../../../shared/enums.ts';
import {
  TN_BOUNDS,
  type BoundingBox,
  type GisAssetType,
  type GisMeterType,
  type GisPipeMaterial,
  type SpatialEngineStatusDto,
} from '../../../shared/geographic-intelligence.ts';
import type {
  MeterOperationalStatus,
  PipeMaterialCode,
} from '../../../shared/leakage-prioritisation.ts';
import { type AccessScope } from '../../../shared/permissions.ts';
import type { NeerguardDatabase } from '../index.ts';
import { isConnectionError, isPostgisCapabilityError, wrapDatabaseError } from '../errors.ts';
import {
  distributionZones,
  flowMeters,
  infrastructureAssets,
  pipelineSegments,
} from '../schema/infrastructure.ts';
import { districts, utilities } from '../schema/jurisdiction.ts';

/**
 * Explicit repository bounds preventing unbounded statewide retrieval in both
 * PostGIS and non-PostGIS fallback modes.
 */
export const GIS_QUERY_LIMITS = {
  districtsMax: 50,
  zonesMax: 200,
  pipelinesMax: 1000,
  assetsMax: 1000,
  metersMax: 1000,
  hotspotsMax: 500,
  hotspotPageSize: 100,
  fallbackScanDistrictsMax: 200,
  fallbackScanZonesMax: 500,
  fallbackScanPipelinesMax: 2000,
  dataQualityInspectPerTable: 500,
} as const;

export interface GeographicStoreOptions {
  /** Injectable clock for deterministic TTL testing (defaults to Date.now). */
  now?: () => number;
  /** Cache TTL when PostGIS extension and all geom columns are ready (default 60s). */
  readyCacheTtlMs?: number;
  /** Cache TTL when PostGIS extension or geom columns are absent (default 15s for late enablement). */
  missingCacheTtlMs?: number;
  /** Backoff TTL after a transient DB/detection error so recovery is fast (default 2s). */
  errorRetryTtlMs?: number;
}

const DEFAULT_STORE_TTLS = {
  readyCacheTtlMs: 60_000,
  missingCacheTtlMs: 15_000,
  errorRetryTtlMs: 2_000,
} as const;

const GEO_TABLES = [
  'districts',
  'distribution_zones',
  'pipeline_segments',
  'infrastructure_assets',
  'flow_meters',
] as const;

function toNumber(v: string | number | null | undefined): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toNumberOrNull(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseOrigins(raw: unknown): DataOrigin[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is DataOrigin => typeof v === 'string');
}

function resolveBoundedLimit(requested: number | undefined, max: number): number {
  if (requested === undefined || !Number.isFinite(requested)) return max;
  const intVal = Math.floor(requested);
  if (intVal < 1) return 1;
  return Math.min(intVal, max);
}

export interface StoredDistrictGeoRow {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  primaryUtilityCode: string;
  centerLat: number;
  centerLng: number;
  populationEst: number | null;
  boundaryGeojson: Record<string, unknown> | null;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface StoredZoneGeoRow {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  adminUnitId: string;
  areaSqkm: number | null;
  estimatedConnections: number | null;
  meteredConnections: number | null;
  estimatedPopulation: number | null;
  targetSupplyMld: number | null;
  centerLat: number;
  centerLng: number;
  boundaryGeojson: Record<string, unknown> | null;
  isActive: boolean;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface StoredPipelineGeoRow {
  id: string;
  segmentCode: string;
  zoneId: string;
  zoneCode: string;
  districtId: string;
  nameEn: string;
  nameTa: string;
  material: PipeMaterialCode;
  diameterMm: number;
  lengthM: number;
  installedYear: number | null;
  nominalPressureBar: number | null;
  conditionScore: number | null;
  geometryGeojson: Record<string, unknown> | null;
  isActive: boolean;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface StoredAssetGeoRow {
  id: string;
  assetCode: string;
  zoneId: string;
  zoneCode: string;
  districtId: string;
  assetType: GisAssetType;
  nameEn: string;
  nameTa: string;
  capacityKl: number | null;
  commissionedYear: number | null;
  operationalStatus: string;
  lat: number;
  lng: number;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface StoredMeterGeoRow {
  id: string;
  meterCode: string;
  zoneId: string;
  zoneCode: string;
  districtId: string;
  pipelineSegmentId: string | null;
  meterType: GisMeterType;
  status: MeterOperationalStatus;
  uncertaintyPct: number;
  lastCalibratedAt: string | null;
  lat: number;
  lng: number;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface GeographicLoadFilters {
  districtId?: string;
  zoneId?: string;
  ids?: readonly string[];
  dataOrigin?: DataOrigin;
  bbox?: BoundingBox;
  includeInactive?: boolean;
  pipeMaterial?: GisPipeMaterial;
  assetType?: GisAssetType;
  meterStatus?: MeterOperationalStatus;
  /** Maximum rows to fetch from PostgreSQL (bounded by GIS_QUERY_LIMITS). */
  limit?: number;
}

export interface GeographicOverviewAggregate {
  districts: number;
  zones: number;
  pipelines: number;
  assets: number;
  meters: number;
  missingDistrictBoundaries: number;
  missingZoneBoundaries: number;
  missingPipelineGeometries: number;
  missingPostgisGeomCount: number;
  hasSchematicBoundaries: boolean;
  bounds: BoundingBox | null;
  originsPresent: DataOrigin[];
}

export interface GeographicTableQualityAggregate {
  total: number;
  missingGeometry: number;
  outOfWgs84: number;
  outOfTnBounds: number;
  missingPostgisGeom: number;
  originsPresent: DataOrigin[];
}

export interface GeographicDataQualityAggregate {
  districts: GeographicTableQualityAggregate;
  zones: GeographicTableQualityAggregate;
  pipelines: GeographicTableQualityAggregate;
  assets: GeographicTableQualityAggregate;
  meters: GeographicTableQualityAggregate;
}

export interface GeographicDataset {
  spatialEngine: SpatialEngineStatusDto;
  districts: StoredDistrictGeoRow[];
  zones: StoredZoneGeoRow[];
  pipelines: StoredPipelineGeoRow[];
  assets: StoredAssetGeoRow[];
  meters: StoredMeterGeoRow[];
}

export interface GeographicStore {
  readonly isConfigured: boolean;
  detectSpatialEngine(): Promise<SpatialEngineStatusDto>;
  resetCapabilitiesCache?(): void;
  countZonesByDistrict(
    scope: AccessScope,
    filters?: Pick<GeographicLoadFilters, 'districtId' | 'zoneId' | 'dataOrigin' | 'includeInactive'>,
  ): Promise<Map<string, number>>;
  aggregateOverview(
    scope: AccessScope,
    filters?: Pick<GeographicLoadFilters, 'districtId' | 'zoneId' | 'dataOrigin'>,
  ): Promise<GeographicOverviewAggregate>;
  aggregateDataQuality(
    scope: AccessScope,
    filters?: Pick<GeographicLoadFilters, 'districtId' | 'zoneId' | 'dataOrigin'>,
  ): Promise<GeographicDataQualityAggregate>;
  loadDistricts(scope: AccessScope, filters?: GeographicLoadFilters): Promise<StoredDistrictGeoRow[]>;
  loadZones(scope: AccessScope, filters?: GeographicLoadFilters): Promise<StoredZoneGeoRow[]>;
  loadPipelines(scope: AccessScope, filters?: GeographicLoadFilters): Promise<StoredPipelineGeoRow[]>;
  loadAssets(scope: AccessScope, filters?: GeographicLoadFilters): Promise<StoredAssetGeoRow[]>;
  loadMeters(scope: AccessScope, filters?: GeographicLoadFilters): Promise<StoredMeterGeoRow[]>;
}

const EMPTY_TABLE_QUALITY: GeographicTableQualityAggregate = {
  total: 0,
  missingGeometry: 0,
  outOfWgs84: 0,
  outOfTnBounds: 0,
  missingPostgisGeom: 0,
  originsPresent: [],
};

const EMPTY_OVERVIEW_AGG: GeographicOverviewAggregate = {
  districts: 0,
  zones: 0,
  pipelines: 0,
  assets: 0,
  meters: 0,
  missingDistrictBoundaries: 0,
  missingZoneBoundaries: 0,
  missingPipelineGeometries: 0,
  missingPostgisGeomCount: 0,
  hasSchematicBoundaries: false,
  bounds: null,
  originsPresent: [],
};

const EMPTY_DATA_QUALITY_AGG: GeographicDataQualityAggregate = {
  districts: { ...EMPTY_TABLE_QUALITY },
  zones: { ...EMPTY_TABLE_QUALITY },
  pipelines: { ...EMPTY_TABLE_QUALITY },
  assets: { ...EMPTY_TABLE_QUALITY },
  meters: { ...EMPTY_TABLE_QUALITY },
};

export function createUnconfiguredGeographicStore(): GeographicStore {
  const engine: SpatialEngineStatusDto = {
    mode: 'FALLBACK_GEOJSON',
    postgisInstalled: false,
    postgisVersion: null,
    srid: 4326,
    health: 'POSTGIS_UNAVAILABLE',
    fallbackReason: 'Database is not configured.',
    degraded: true,
  };
  return {
    isConfigured: false,
    async detectSpatialEngine() {
      return engine;
    },
    async countZonesByDistrict() {
      return new Map();
    },
    async aggregateOverview() {
      return { ...EMPTY_OVERVIEW_AGG };
    },
    async aggregateDataQuality() {
      return {
        districts: { ...EMPTY_TABLE_QUALITY },
        zones: { ...EMPTY_TABLE_QUALITY },
        pipelines: { ...EMPTY_TABLE_QUALITY },
        assets: { ...EMPTY_TABLE_QUALITY },
        meters: { ...EMPTY_TABLE_QUALITY },
      };
    },
    async loadDistricts() {
      return [];
    },
    async loadZones() {
      return [];
    },
    async loadPipelines() {
      return [];
    },
    async loadAssets() {
      return [];
    },
    async loadMeters() {
      return [];
    },
  };
}

interface GeomColumnCapabilities {
  status: SpatialEngineStatusDto;
  hasDistrictGeom: boolean;
  hasZoneGeom: boolean;
  hasPipelineGeom: boolean;
  hasAssetGeom: boolean;
  hasMeterGeom: boolean;
}

export function hasEmptyScope(scope: AccessScope): boolean {
  return !scope.hasStatewideRead && scope.districtIds.length === 0 && scope.zoneIds.length === 0;
}

function buildDistrictScopeCondition(scope: AccessScope): SQL | undefined {
  if (scope.hasStatewideRead) return undefined;
  const parts: SQL[] = [];
  if (scope.districtIds.length > 0) {
    parts.push(inArray(districts.id, [...scope.districtIds]));
  }
  if (scope.zoneIds.length > 0) {
    parts.push(
      sql`${districts.id} IN (SELECT district_id FROM distribution_zones WHERE id IN (${sql.join(
        scope.zoneIds.map((id) => sql`${id}`),
        sql`, `,
      )}))`,
    );
  }
  if (parts.length === 0) return sql`FALSE`;
  return parts.length === 1 ? parts[0] : or(...parts);
}

function buildZoneScopeCondition(scope: AccessScope): SQL | undefined {
  if (scope.hasStatewideRead) return undefined;
  const parts: SQL[] = [];
  if (scope.districtIds.length > 0) {
    parts.push(inArray(distributionZones.districtId, [...scope.districtIds]));
  }
  if (scope.zoneIds.length > 0) {
    parts.push(inArray(distributionZones.id, [...scope.zoneIds]));
  }
  if (parts.length === 0) return sql`FALSE`;
  return parts.length === 1 ? parts[0] : or(...parts);
}

function mergeBounds(
  candidates: readonly (BoundingBox | null)[],
): BoundingBox | null {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const b of candidates) {
    if (!b) continue;
    minLng = Math.min(minLng, b.minLng);
    minLat = Math.min(minLat, b.minLat);
    maxLng = Math.max(maxLng, b.maxLng);
    maxLat = Math.max(maxLat, b.maxLat);
  }
  if (!Number.isFinite(minLng)) return null;
  return { minLng, minLat, maxLng, maxLat };
}

function extractBounds(row: {
  min_lng?: string | number | null;
  min_lat?: string | number | null;
  max_lng?: string | number | null;
  max_lat?: string | number | null;
}): BoundingBox | null {
  const minLng = toNumberOrNull(row.min_lng);
  const minLat = toNumberOrNull(row.min_lat);
  const maxLng = toNumberOrNull(row.max_lng);
  const maxLat = toNumberOrNull(row.max_lat);
  if (minLng === null || minLat === null || maxLng === null || maxLat === null) return null;
  return { minLng, minLat, maxLng, maxLat };
}

function createDegradedFallbackCaps(params: {
  nowIso: string;
  health: 'POSTGIS_UNAVAILABLE' | 'DETECTION_ERROR';
  reason: string;
  postgisInstalled?: boolean;
  postgisVersion?: string | null;
}): GeomColumnCapabilities {
  return {
    status: {
      mode: 'FALLBACK_GEOJSON',
      postgisInstalled: params.postgisInstalled ?? false,
      postgisVersion: params.postgisVersion ?? null,
      srid: 4326,
      health: params.health,
      fallbackReason: params.reason,
      lastCheckedAt: params.nowIso,
      degraded: params.health === 'DETECTION_ERROR',
    },
    hasDistrictGeom: false,
    hasZoneGeom: false,
    hasPipelineGeom: false,
    hasAssetGeom: false,
    hasMeterGeom: false,
  };
}

export function createDatabaseZoneParentResolver(
  getDb: () => NeerguardDatabase,
): (zoneId: string) => Promise<string | undefined> {
  return async (zoneId: string) => {
    try {
      const db = getDb();
      const rows = await db
        .select({ districtId: distributionZones.districtId })
        .from(distributionZones)
        .where(eq(distributionZones.id, zoneId))
        .limit(1);
      return rows[0]?.districtId;
    } catch {
      return undefined;
    }
  };
}

export function createDatabaseGeographicStore(
  getDb: () => NeerguardDatabase,
  options: GeographicStoreOptions = {},
): GeographicStore {
  const now = options.now ?? (() => Date.now());
  const readyCacheTtlMs = options.readyCacheTtlMs ?? DEFAULT_STORE_TTLS.readyCacheTtlMs;
  const missingCacheTtlMs = options.missingCacheTtlMs ?? DEFAULT_STORE_TTLS.missingCacheTtlMs;
  const errorRetryTtlMs = options.errorRetryTtlMs ?? DEFAULT_STORE_TTLS.errorRetryTtlMs;

  let cachedEntry: { caps: GeomColumnCapabilities; expiresAt: number } | null = null;
  let inflightProbe: Promise<GeomColumnCapabilities> | null = null;

  function cacheCaps(caps: GeomColumnCapabilities, ttlMs: number): GeomColumnCapabilities {
    cachedEntry = { caps, expiresAt: now() + ttlMs };
    return caps;
  }

  function invalidateCapabilities(): void {
    cachedEntry = null;
  }

  function markSpatialDegraded(reason: string, postgisVersion: string | null): GeomColumnCapabilities {
    return cacheCaps(
      {
        status: {
          mode: 'FALLBACK_GEOJSON',
          postgisInstalled: false,
          postgisVersion,
          srid: 4326,
          health: 'DETECTION_ERROR',
          fallbackReason: reason,
          lastCheckedAt: new Date(now()).toISOString(),
          degraded: true,
        },
        hasDistrictGeom: false,
        hasZoneGeom: false,
        hasPipelineGeom: false,
        hasAssetGeom: false,
        hasMeterGeom: false,
      },
      errorRetryTtlMs,
    );
  }

  async function runCapabilityProbe(): Promise<GeomColumnCapabilities> {
    const db = getDb();
    const checkedAtIso = new Date(now()).toISOString();
    try {
      const extRes = await db.execute(sql`
        SELECT extversion
        FROM pg_extension
        WHERE extname = 'postgis'
        LIMIT 1
      `);
      if (extRes.rows.length === 0) {
        return cacheCaps(
          createDegradedFallbackCaps({
            nowIso: checkedAtIso,
            health: 'POSTGIS_UNAVAILABLE',
            reason:
              'PostGIS extension is not installed on this PostgreSQL instance; operating in bounded GeoJSON fallback mode.',
          }),
          missingCacheTtlMs,
        );
      }

      const postgisVersion = String((extRes.rows[0] as { extversion?: string }).extversion ?? '');
      const colRes = await db.execute(sql`
        SELECT table_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND column_name = 'geom'
          AND table_name IN (
            'districts',
            'distribution_zones',
            'pipeline_segments',
            'infrastructure_assets',
            'flow_meters'
          )
      `);
      const tablesWithGeom = new Set(
        colRes.rows.map((r) => String((r as { table_name: string }).table_name)),
      );
      const missingTables = GEO_TABLES.filter((t) => !tablesWithGeom.has(t));

      if (tablesWithGeom.size === 0) {
        return cacheCaps(
          {
            status: {
              mode: 'FALLBACK_GEOJSON',
              postgisInstalled: true,
              postgisVersion: postgisVersion || null,
              srid: 4326,
              health: 'POSTGIS_SCHEMA_MISSING',
              fallbackReason:
                'PostGIS extension is installed, but SRID 4326 geom columns are missing. Run late-PostGIS reconciliation (npm run db:postgis:enable).',
              lastCheckedAt: checkedAtIso,
              degraded: true,
            },
            hasDistrictGeom: false,
            hasZoneGeom: false,
            hasPipelineGeom: false,
            hasAssetGeom: false,
            hasMeterGeom: false,
          },
          missingCacheTtlMs,
        );
      }

      const hasAllGeom = missingTables.length === 0;
      const caps: GeomColumnCapabilities = {
        status: {
          mode: 'POSTGIS',
          postgisInstalled: true,
          postgisVersion: postgisVersion || null,
          srid: 4326,
          health: hasAllGeom ? 'POSTGIS_READY' : 'POSTGIS_SCHEMA_MISSING',
          fallbackReason: hasAllGeom
            ? null
            : `Partial PostGIS schema detected; missing geom column on: ${missingTables.join(', ')}. Run npm run db:postgis:enable.`,
          lastCheckedAt: checkedAtIso,
          degraded: !hasAllGeom,
        },
        hasDistrictGeom: tablesWithGeom.has('districts'),
        hasZoneGeom: tablesWithGeom.has('distribution_zones'),
        hasPipelineGeom: tablesWithGeom.has('pipeline_segments'),
        hasAssetGeom: tablesWithGeom.has('infrastructure_assets'),
        hasMeterGeom: tablesWithGeom.has('flow_meters'),
      };
      return cacheCaps(caps, hasAllGeom ? readyCacheTtlMs : missingCacheTtlMs);
    } catch (err) {
      const reason = isConnectionError(err)
        ? 'Database connection interrupted during PostGIS capability check; falling back temporarily and will retry automatically.'
        : 'PostGIS capability detection query failed; operating in degraded fallback mode until recovery probe succeeds.';
      return cacheCaps(
        createDegradedFallbackCaps({
          nowIso: checkedAtIso,
          health: 'DETECTION_ERROR',
          reason,
        }),
        errorRetryTtlMs,
      );
    }
  }

  async function detectCapabilities(): Promise<GeomColumnCapabilities> {
    if (cachedEntry && now() < cachedEntry.expiresAt) {
      return cachedEntry.caps;
    }
    if (!inflightProbe) {
      inflightProbe = runCapabilityProbe().finally(() => {
        inflightProbe = null;
      });
    }
    return inflightProbe;
  }

  async function executeWithSpatialRecovery<T>(
    label: string,
    hasGeom: (caps: GeomColumnCapabilities) => boolean,
    run: (caps: GeomColumnCapabilities) => Promise<T>,
  ): Promise<T> {
    const caps = await detectCapabilities();
    try {
      return await run(caps);
    } catch (err) {
      if (isConnectionError(err)) {
        invalidateCapabilities();
        throw wrapDatabaseError(err, label);
      }
      if (hasGeom(caps) && isPostgisCapabilityError(err)) {
        const degradedCaps = markSpatialDegraded(
          `PostGIS spatial query failed during ${label}; retried once using bounded GeoJSON fallback.`,
          caps.status.postgisVersion,
        );
        try {
          return await run(degradedCaps);
        } catch (fallbackErr) {
          if (isConnectionError(fallbackErr)) {
            invalidateCapabilities();
          }
          throw wrapDatabaseError(fallbackErr, label);
        }
      }
      throw wrapDatabaseError(err, label);
    }
  }

  return {
    isConfigured: true,

    resetCapabilitiesCache() {
      invalidateCapabilities();
    },

    async detectSpatialEngine() {
      const caps = await detectCapabilities();
      return caps.status;
    },

    async countZonesByDistrict(scope, filters = {}) {
      if (hasEmptyScope(scope)) return new Map();
      try {
        const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildZoneScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) conds.push(eq(distributionZones.id, filters.zoneId));
        if (filters.dataOrigin) conds.push(eq(distributionZones.dataOrigin, filters.dataOrigin));
        if (!filters.includeInactive) conds.push(eq(distributionZones.isActive, true));

        const rows = await db
          .select({
            districtId: distributionZones.districtId,
            zoneCount: sql<number>`COUNT(*)::int`,
          })
          .from(distributionZones)
          .where(conds.length > 0 ? and(...conds) : undefined)
          .groupBy(distributionZones.districtId);

        const counts = new Map<string, number>();
        for (const row of rows) {
          counts.set(row.districtId, Number(row.zoneCount));
        }
        return counts;
      } catch (err) {
        if (isConnectionError(err)) invalidateCapabilities();
        throw wrapDatabaseError(err, 'count geographic zones by district');
      }
    },

    async aggregateOverview(scope, filters = {}) {
      if (hasEmptyScope(scope)) return { ...EMPTY_OVERVIEW_AGG };
      return executeWithSpatialRecovery(
        'aggregate geographic overview',
        (c) =>
          c.hasDistrictGeom ||
          c.hasZoneGeom ||
          c.hasPipelineGeom ||
          c.hasAssetGeom ||
          c.hasMeterGeom,
        async (caps) => {
          const db = getDb();

        const distConds: SQL[] = [];
        const distScope = buildDistrictScopeCondition(scope);
        if (distScope) distConds.push(distScope);
        if (filters.districtId) distConds.push(eq(districts.id, filters.districtId));
        if (filters.zoneId) {
          distConds.push(
            sql`${districts.id} IN (SELECT district_id FROM distribution_zones WHERE id = ${filters.zoneId})`,
          );
        }
        if (filters.dataOrigin) distConds.push(eq(districts.dataOrigin, filters.dataOrigin));

        const zoneConds: SQL[] = [];
        const zoneScope = buildZoneScopeCondition(scope);
        if (zoneScope) zoneConds.push(zoneScope);
        if (filters.districtId) zoneConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) zoneConds.push(eq(distributionZones.id, filters.zoneId));
        if (filters.dataOrigin) zoneConds.push(eq(distributionZones.dataOrigin, filters.dataOrigin));

        const pipeConds: SQL[] = [];
        if (zoneScope) pipeConds.push(zoneScope);
        if (filters.districtId) pipeConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) pipeConds.push(eq(pipelineSegments.zoneId, filters.zoneId));
        if (filters.dataOrigin) pipeConds.push(eq(pipelineSegments.dataOrigin, filters.dataOrigin));

        const assetConds: SQL[] = [];
        if (zoneScope) assetConds.push(zoneScope);
        if (filters.districtId) assetConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) assetConds.push(eq(infrastructureAssets.zoneId, filters.zoneId));
        if (filters.dataOrigin) assetConds.push(eq(infrastructureAssets.dataOrigin, filters.dataOrigin));

        const meterConds: SQL[] = [];
        if (zoneScope) meterConds.push(zoneScope);
        if (filters.districtId) meterConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) meterConds.push(eq(flowMeters.zoneId, filters.zoneId));
        if (filters.dataOrigin) meterConds.push(eq(flowMeters.dataOrigin, filters.dataOrigin));

        const distMissingPostgis = caps.hasDistrictGeom
          ? sql<number>`COUNT(*) FILTER (WHERE ${districts.boundaryGeojson} IS NOT NULL AND ${districts}.geom IS NULL)::int`
          : sql<number>`0`;
        const zoneMissingPostgis = caps.hasZoneGeom
          ? sql<number>`COUNT(*) FILTER (WHERE ${distributionZones}.geom IS NULL)::int`
          : sql<number>`0`;
        const pipeMissingPostgis = caps.hasPipelineGeom
          ? sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments}.geom IS NULL)::int`
          : sql<number>`0`;
        const assetMissingPostgis = caps.hasAssetGeom
          ? sql<number>`COUNT(*) FILTER (WHERE ${infrastructureAssets}.geom IS NULL)::int`
          : sql<number>`0`;
        const meterMissingPostgis = caps.hasMeterGeom
          ? sql<number>`COUNT(*) FILTER (WHERE ${flowMeters}.geom IS NULL)::int`
          : sql<number>`0`;

        const [dAgg, zAgg, pAgg, aAgg, mAgg] = await Promise.all([
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingBoundary: sql<number>`COUNT(*) FILTER (WHERE ${districts.boundaryGeojson} IS NULL)::int`,
              schematicBoundary: sql<number>`COUNT(*) FILTER (WHERE ${districts.boundaryGeojson} IS NOT NULL AND ${districts.dataOrigin} = 'SYNTHETIC_DEMO')::int`,
              missingPostgis: distMissingPostgis,
              min_lng: sql<string | null>`MIN(${districts.centerLng}) FILTER (WHERE ${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90)`,
              min_lat: sql<string | null>`MIN(${districts.centerLat}) FILTER (WHERE ${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90)`,
              max_lng: sql<string | null>`MAX(${districts.centerLng}) FILTER (WHERE ${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90)`,
              max_lat: sql<string | null>`MAX(${districts.centerLat}) FILTER (WHERE ${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90)`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${districts.dataOrigin}::text)`,
            })
            .from(districts)
            .where(distConds.length > 0 ? and(...distConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              activeTotal: sql<number>`COUNT(*) FILTER (WHERE ${distributionZones.isActive} = true)::int`,
              missingBoundary: sql<number>`COUNT(*) FILTER (WHERE ${distributionZones.boundaryGeojson} IS NULL)::int`,
              syntheticCount: sql<number>`COUNT(*) FILTER (WHERE ${distributionZones.isActive} = true AND ${distributionZones.dataOrigin} = 'SYNTHETIC_DEMO')::int`,
              missingPostgis: zoneMissingPostgis,
              min_lng: sql<string | null>`MIN(${distributionZones.centerLng}) FILTER (WHERE ${distributionZones.isActive} = true AND ${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90)`,
              min_lat: sql<string | null>`MIN(${distributionZones.centerLat}) FILTER (WHERE ${distributionZones.isActive} = true AND ${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90)`,
              max_lng: sql<string | null>`MAX(${distributionZones.centerLng}) FILTER (WHERE ${distributionZones.isActive} = true AND ${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90)`,
              max_lat: sql<string | null>`MAX(${distributionZones.centerLat}) FILTER (WHERE ${distributionZones.isActive} = true AND ${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90)`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${distributionZones.dataOrigin}::text) FILTER (WHERE ${distributionZones.isActive} = true)`,
            })
            .from(distributionZones)
            .where(zoneConds.length > 0 ? and(...zoneConds) : undefined),
          db
            .select({
              activeTotal: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments.isActive} = true)::int`,
              missingGeom: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments.geometryGeojson} IS NULL)::int`,
              syntheticCount: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments.isActive} = true AND ${pipelineSegments.dataOrigin} = 'SYNTHETIC_DEMO')::int`,
              missingPostgis: pipeMissingPostgis,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${pipelineSegments.dataOrigin}::text) FILTER (WHERE ${pipelineSegments.isActive} = true)`,
            })
            .from(pipelineSegments)
            .innerJoin(distributionZones, eq(pipelineSegments.zoneId, distributionZones.id))
            .where(pipeConds.length > 0 ? and(...pipeConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingPostgis: assetMissingPostgis,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${infrastructureAssets.dataOrigin}::text)`,
            })
            .from(infrastructureAssets)
            .innerJoin(distributionZones, eq(infrastructureAssets.zoneId, distributionZones.id))
            .where(assetConds.length > 0 ? and(...assetConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingPostgis: meterMissingPostgis,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${flowMeters.dataOrigin}::text)`,
            })
            .from(flowMeters)
            .innerJoin(distributionZones, eq(flowMeters.zoneId, distributionZones.id))
            .where(meterConds.length > 0 ? and(...meterConds) : undefined),
        ]);

        const d = dAgg[0];
        const z = zAgg[0];
        const p = pAgg[0];
        const a = aAgg[0];
        const m = mAgg[0];

        const originsPresent = [
          ...new Set([
            ...parseOrigins(d?.origins),
            ...parseOrigins(z?.origins),
            ...parseOrigins(p?.origins),
            ...parseOrigins(a?.origins),
            ...parseOrigins(m?.origins),
          ]),
        ];

        return {
          districts: Number(d?.total ?? 0),
          zones: Number(z?.activeTotal ?? 0),
          pipelines: Number(p?.activeTotal ?? 0),
          assets: Number(a?.total ?? 0),
          meters: Number(m?.total ?? 0),
          missingDistrictBoundaries: Number(d?.missingBoundary ?? 0),
          missingZoneBoundaries: Number(z?.missingBoundary ?? 0),
          missingPipelineGeometries: Number(p?.missingGeom ?? 0),
          missingPostgisGeomCount:
            Number(d?.missingPostgis ?? 0) +
            Number(z?.missingPostgis ?? 0) +
            Number(p?.missingPostgis ?? 0) +
            Number(a?.missingPostgis ?? 0) +
            Number(m?.missingPostgis ?? 0),
          hasSchematicBoundaries:
            Number(d?.schematicBoundary ?? 0) > 0 ||
            Number(z?.syntheticCount ?? 0) > 0 ||
            Number(p?.syntheticCount ?? 0) > 0,
          bounds: mergeBounds([z ? extractBounds(z) : null, d ? extractBounds(d) : null]),
          originsPresent,
        };
        },
      );
    },

    async aggregateDataQuality(scope, filters = {}) {
      if (hasEmptyScope(scope)) {
        return {
          districts: { ...EMPTY_TABLE_QUALITY },
          zones: { ...EMPTY_TABLE_QUALITY },
          pipelines: { ...EMPTY_TABLE_QUALITY },
          assets: { ...EMPTY_TABLE_QUALITY },
          meters: { ...EMPTY_TABLE_QUALITY },
        };
      }
      return executeWithSpatialRecovery(
        'aggregate geographic data quality',
        (c) =>
          c.hasDistrictGeom ||
          c.hasZoneGeom ||
          c.hasPipelineGeom ||
          c.hasAssetGeom ||
          c.hasMeterGeom,
        async (caps) => {
          const db = getDb();
        const { minLng, minLat, maxLng, maxLat } = TN_BOUNDS;

        const distConds: SQL[] = [];
        const distScope = buildDistrictScopeCondition(scope);
        if (distScope) distConds.push(distScope);
        if (filters.districtId) distConds.push(eq(districts.id, filters.districtId));
        if (filters.zoneId) {
          distConds.push(
            sql`${districts.id} IN (SELECT district_id FROM distribution_zones WHERE id = ${filters.zoneId})`,
          );
        }
        if (filters.dataOrigin) distConds.push(eq(districts.dataOrigin, filters.dataOrigin));

        const zoneConds: SQL[] = [];
        const zoneScope = buildZoneScopeCondition(scope);
        if (zoneScope) zoneConds.push(zoneScope);
        if (filters.districtId) zoneConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) zoneConds.push(eq(distributionZones.id, filters.zoneId));
        if (filters.dataOrigin) zoneConds.push(eq(distributionZones.dataOrigin, filters.dataOrigin));

        const pipeConds: SQL[] = [];
        if (zoneScope) pipeConds.push(zoneScope);
        if (filters.districtId) pipeConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) pipeConds.push(eq(pipelineSegments.zoneId, filters.zoneId));
        if (filters.dataOrigin) pipeConds.push(eq(pipelineSegments.dataOrigin, filters.dataOrigin));

        const assetConds: SQL[] = [];
        if (zoneScope) assetConds.push(zoneScope);
        if (filters.districtId) assetConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) assetConds.push(eq(infrastructureAssets.zoneId, filters.zoneId));
        if (filters.dataOrigin) assetConds.push(eq(infrastructureAssets.dataOrigin, filters.dataOrigin));

        const meterConds: SQL[] = [];
        if (zoneScope) meterConds.push(zoneScope);
        if (filters.districtId) meterConds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) meterConds.push(eq(flowMeters.zoneId, filters.zoneId));
        if (filters.dataOrigin) meterConds.push(eq(flowMeters.dataOrigin, filters.dataOrigin));

        const [dAgg, zAgg, pAgg, aAgg, mAgg] = await Promise.all([
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingGeometry: sql<number>`COUNT(*) FILTER (WHERE ${districts.boundaryGeojson} IS NULL)::int`,
              outOfWgs84: sql<number>`COUNT(*) FILTER (WHERE NOT (${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90))::int`,
              outOfTnBounds: sql<number>`COUNT(*) FILTER (WHERE (${districts.centerLng} BETWEEN -180 AND 180 AND ${districts.centerLat} BETWEEN -90 AND 90) AND NOT (${districts.centerLng} BETWEEN ${minLng} AND ${maxLng} AND ${districts.centerLat} BETWEEN ${minLat} AND ${maxLat}))::int`,
              missingPostgisGeom: caps.hasDistrictGeom
                ? sql<number>`COUNT(*) FILTER (WHERE ${districts.boundaryGeojson} IS NOT NULL AND ${districts}.geom IS NULL)::int`
                : sql<number>`0`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${districts.dataOrigin}::text)`,
            })
            .from(districts)
            .where(distConds.length > 0 ? and(...distConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingGeometry: sql<number>`COUNT(*) FILTER (WHERE ${distributionZones.boundaryGeojson} IS NULL)::int`,
              outOfWgs84: sql<number>`COUNT(*) FILTER (WHERE NOT (${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90))::int`,
              outOfTnBounds: sql<number>`COUNT(*) FILTER (WHERE (${distributionZones.centerLng} BETWEEN -180 AND 180 AND ${distributionZones.centerLat} BETWEEN -90 AND 90) AND NOT (${distributionZones.centerLng} BETWEEN ${minLng} AND ${maxLng} AND ${distributionZones.centerLat} BETWEEN ${minLat} AND ${maxLat}))::int`,
              missingPostgisGeom: caps.hasZoneGeom
                ? sql<number>`COUNT(*) FILTER (WHERE ${distributionZones}.geom IS NULL)::int`
                : sql<number>`0`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${distributionZones.dataOrigin}::text)`,
            })
            .from(distributionZones)
            .where(zoneConds.length > 0 ? and(...zoneConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              missingGeometry: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments.geometryGeojson} IS NULL)::int`,
              missingPostgisGeom: caps.hasPipelineGeom
                ? sql<number>`COUNT(*) FILTER (WHERE ${pipelineSegments}.geom IS NULL)::int`
                : sql<number>`0`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${pipelineSegments.dataOrigin}::text)`,
            })
            .from(pipelineSegments)
            .innerJoin(distributionZones, eq(pipelineSegments.zoneId, distributionZones.id))
            .where(pipeConds.length > 0 ? and(...pipeConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              outOfWgs84: sql<number>`COUNT(*) FILTER (WHERE NOT (${infrastructureAssets.lng} BETWEEN -180 AND 180 AND ${infrastructureAssets.lat} BETWEEN -90 AND 90))::int`,
              outOfTnBounds: sql<number>`COUNT(*) FILTER (WHERE (${infrastructureAssets.lng} BETWEEN -180 AND 180 AND ${infrastructureAssets.lat} BETWEEN -90 AND 90) AND NOT (${infrastructureAssets.lng} BETWEEN ${minLng} AND ${maxLng} AND ${infrastructureAssets.lat} BETWEEN ${minLat} AND ${maxLat}))::int`,
              missingPostgisGeom: caps.hasAssetGeom
                ? sql<number>`COUNT(*) FILTER (WHERE ${infrastructureAssets}.geom IS NULL)::int`
                : sql<number>`0`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${infrastructureAssets.dataOrigin}::text)`,
            })
            .from(infrastructureAssets)
            .innerJoin(distributionZones, eq(infrastructureAssets.zoneId, distributionZones.id))
            .where(assetConds.length > 0 ? and(...assetConds) : undefined),
          db
            .select({
              total: sql<number>`COUNT(*)::int`,
              outOfWgs84: sql<number>`COUNT(*) FILTER (WHERE NOT (${flowMeters.lng} BETWEEN -180 AND 180 AND ${flowMeters.lat} BETWEEN -90 AND 90))::int`,
              outOfTnBounds: sql<number>`COUNT(*) FILTER (WHERE (${flowMeters.lng} BETWEEN -180 AND 180 AND ${flowMeters.lat} BETWEEN -90 AND 90) AND NOT (${flowMeters.lng} BETWEEN ${minLng} AND ${maxLng} AND ${flowMeters.lat} BETWEEN ${minLat} AND ${maxLat}))::int`,
              missingPostgisGeom: caps.hasMeterGeom
                ? sql<number>`COUNT(*) FILTER (WHERE ${flowMeters}.geom IS NULL)::int`
                : sql<number>`0`,
              origins: sql<string[] | null>`ARRAY_AGG(DISTINCT ${flowMeters.dataOrigin}::text)`,
            })
            .from(flowMeters)
            .innerJoin(distributionZones, eq(flowMeters.zoneId, distributionZones.id))
            .where(meterConds.length > 0 ? and(...meterConds) : undefined),
        ]);

        const toTableAgg = (row?: {
          total?: number;
          missingGeometry?: number;
          outOfWgs84?: number;
          outOfTnBounds?: number;
          missingPostgisGeom?: number;
          origins?: string[] | null;
        }): GeographicTableQualityAggregate => ({
          total: Number(row?.total ?? 0),
          missingGeometry: Number(row?.missingGeometry ?? 0),
          outOfWgs84: Number(row?.outOfWgs84 ?? 0),
          outOfTnBounds: Number(row?.outOfTnBounds ?? 0),
          missingPostgisGeom: Number(row?.missingPostgisGeom ?? 0),
          originsPresent: parseOrigins(row?.origins),
        });

        return {
          districts: toTableAgg(dAgg[0]),
          zones: toTableAgg(zAgg[0]),
          pipelines: toTableAgg(pAgg[0]),
          assets: toTableAgg(aAgg[0]),
          meters: toTableAgg(mAgg[0]),
        };
        },
      );
    },

    async loadDistricts(scope, filters = {}) {
      if (hasEmptyScope(scope)) return [];
      if (filters.ids && filters.ids.length === 0) return [];
      return executeWithSpatialRecovery(
        'load geographic districts',
        (c) => c.hasDistrictGeom,
        async (caps) => {
          const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildDistrictScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(districts.id, filters.districtId));
        if (filters.ids) conds.push(inArray(districts.id, [...filters.ids]));
        if (filters.zoneId) {
          conds.push(
            sql`${districts.id} IN (SELECT district_id FROM distribution_zones WHERE id = ${filters.zoneId})`,
          );
        }
        if (filters.dataOrigin) conds.push(eq(districts.dataOrigin, filters.dataOrigin));
        if (filters.bbox && caps.hasDistrictGeom) {
          const { minLng, minLat, maxLng, maxLat } = filters.bbox;
          conds.push(
            sql`(
              (${districts}.geom IS NOT NULL AND ST_Intersects(${districts}.geom, ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)))
              OR (${districts}.geom IS NULL AND ${districts.centerLng} BETWEEN ${minLng} AND ${maxLng} AND ${districts.centerLat} BETWEEN ${minLat} AND ${maxLat})
            )`,
          );
        }
        // Fallback mode intentionally bounds scan instead of treating center_lng/lat as full polygon intersection.
        const maxRows =
          filters.bbox && !caps.hasDistrictGeom
            ? GIS_QUERY_LIMITS.fallbackScanDistrictsMax
            : GIS_QUERY_LIMITS.districtsMax + 1;
        const limit = resolveBoundedLimit(filters.limit, maxRows);

        const hasGeomExpr = caps.hasDistrictGeom
          ? sql<boolean>`${districts}.geom IS NOT NULL`
          : sql<boolean>`FALSE`;

        const rows = await db
          .select({
            id: districts.id,
            code: districts.code,
            nameEn: districts.nameEn,
            nameTa: districts.nameTa,
            primaryUtilityCode: utilities.code,
            centerLat: districts.centerLat,
            centerLng: districts.centerLng,
            populationEst: districts.populationEst,
            boundaryGeojson: districts.boundaryGeojson,
            hasPostgisGeom: hasGeomExpr,
            dataOrigin: districts.dataOrigin,
          })
          .from(districts)
          .innerJoin(utilities, eq(districts.primaryUtilityId, utilities.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(districts.code), asc(districts.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          code: r.code,
          nameEn: r.nameEn,
          nameTa: r.nameTa,
          primaryUtilityCode: r.primaryUtilityCode,
          centerLat: Number(r.centerLat),
          centerLng: Number(r.centerLng),
          populationEst: r.populationEst ?? null,
          boundaryGeojson: r.boundaryGeojson ?? null,
          hasPostgisGeom: Boolean(r.hasPostgisGeom),
          dataOrigin: r.dataOrigin,
        }));
        },
      );
    },

    async loadZones(scope, filters = {}) {
      if (hasEmptyScope(scope)) return [];
      if (filters.ids && filters.ids.length === 0) return [];
      return executeWithSpatialRecovery(
        'load geographic zones',
        (c) => c.hasZoneGeom,
        async (caps) => {
          const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildZoneScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) conds.push(eq(distributionZones.id, filters.zoneId));
        if (filters.ids) conds.push(inArray(distributionZones.id, [...filters.ids]));
        if (filters.dataOrigin) conds.push(eq(distributionZones.dataOrigin, filters.dataOrigin));
        if (!filters.includeInactive) conds.push(eq(distributionZones.isActive, true));
        if (filters.bbox && caps.hasZoneGeom) {
          const { minLng, minLat, maxLng, maxLat } = filters.bbox;
          conds.push(
            sql`(
              (${distributionZones}.geom IS NOT NULL AND ST_Intersects(${distributionZones}.geom, ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)))
              OR (${distributionZones}.geom IS NULL AND ${distributionZones.centerLng} BETWEEN ${minLng} AND ${maxLng} AND ${distributionZones.centerLat} BETWEEN ${minLat} AND ${maxLat})
            )`,
          );
        }

        const maxRows =
          filters.bbox && !caps.hasZoneGeom
            ? GIS_QUERY_LIMITS.fallbackScanZonesMax
            : Math.max(GIS_QUERY_LIMITS.zonesMax + 1, GIS_QUERY_LIMITS.dataQualityInspectPerTable);
        const limit = resolveBoundedLimit(filters.limit ?? GIS_QUERY_LIMITS.zonesMax + 1, maxRows);

        const hasGeomExpr = caps.hasZoneGeom
          ? sql<boolean>`${distributionZones}.geom IS NOT NULL`
          : sql<boolean>`FALSE`;

        const rows = await db
          .select({
            id: distributionZones.id,
            code: distributionZones.code,
            nameEn: distributionZones.nameEn,
            nameTa: distributionZones.nameTa,
            districtId: distributionZones.districtId,
            districtCode: districts.code,
            districtNameEn: districts.nameEn,
            districtNameTa: districts.nameTa,
            adminUnitId: distributionZones.adminUnitId,
            areaSqkm: distributionZones.areaSqkm,
            estimatedConnections: distributionZones.estimatedConnections,
            meteredConnections: distributionZones.meteredConnections,
            estimatedPopulation: distributionZones.estimatedPopulation,
            targetSupplyMld: distributionZones.targetSupplyMld,
            centerLat: distributionZones.centerLat,
            centerLng: distributionZones.centerLng,
            boundaryGeojson: distributionZones.boundaryGeojson,
            isActive: distributionZones.isActive,
            hasPostgisGeom: hasGeomExpr,
            dataOrigin: distributionZones.dataOrigin,
          })
          .from(distributionZones)
          .innerJoin(districts, eq(distributionZones.districtId, districts.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(distributionZones.code), asc(distributionZones.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          code: r.code,
          nameEn: r.nameEn,
          nameTa: r.nameTa,
          districtId: r.districtId,
          districtCode: r.districtCode,
          districtNameEn: r.districtNameEn,
          districtNameTa: r.districtNameTa,
          adminUnitId: r.adminUnitId,
          areaSqkm: toNumberOrNull(r.areaSqkm),
          estimatedConnections: r.estimatedConnections ?? null,
          meteredConnections: r.meteredConnections ?? null,
          estimatedPopulation: r.estimatedPopulation ?? null,
          targetSupplyMld: toNumberOrNull(r.targetSupplyMld),
          centerLat: Number(r.centerLat),
          centerLng: Number(r.centerLng),
          boundaryGeojson: r.boundaryGeojson ?? null,
          isActive: Boolean(r.isActive),
          hasPostgisGeom: Boolean(r.hasPostgisGeom),
          dataOrigin: r.dataOrigin,
        }));
        },
      );
    },

    async loadPipelines(scope, filters = {}) {
      if (hasEmptyScope(scope)) return [];
      if (filters.ids && filters.ids.length === 0) return [];
      return executeWithSpatialRecovery(
        'load pipeline segments',
        (c) => c.hasPipelineGeom,
        async (caps) => {
          const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildZoneScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) conds.push(eq(pipelineSegments.zoneId, filters.zoneId));
        if (filters.ids) conds.push(inArray(pipelineSegments.id, [...filters.ids]));
        if (filters.dataOrigin) conds.push(eq(pipelineSegments.dataOrigin, filters.dataOrigin));
        if (!filters.includeInactive) conds.push(eq(pipelineSegments.isActive, true));
        if (filters.pipeMaterial) conds.push(eq(pipelineSegments.material, filters.pipeMaterial));
        if (filters.bbox && caps.hasPipelineGeom) {
          const { minLng, minLat, maxLng, maxLat } = filters.bbox;
          // Strict SRID 4326 GIST-indexed ST_Intersects (no unbounded OR geom IS NULL scan).
          conds.push(
            sql`${pipelineSegments}.geom IS NOT NULL AND ST_Intersects(${pipelineSegments}.geom, ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326))`,
          );
        }

        const maxRows =
          filters.bbox && !caps.hasPipelineGeom
            ? GIS_QUERY_LIMITS.fallbackScanPipelinesMax
            : GIS_QUERY_LIMITS.pipelinesMax + 1;
        const limit = resolveBoundedLimit(filters.limit ?? GIS_QUERY_LIMITS.pipelinesMax + 1, maxRows);

        const hasGeomExpr = caps.hasPipelineGeom
          ? sql<boolean>`${pipelineSegments}.geom IS NOT NULL`
          : sql<boolean>`FALSE`;

        const rows = await db
          .select({
            id: pipelineSegments.id,
            segmentCode: pipelineSegments.segmentCode,
            zoneId: pipelineSegments.zoneId,
            zoneCode: distributionZones.code,
            districtId: distributionZones.districtId,
            nameEn: pipelineSegments.nameEn,
            nameTa: pipelineSegments.nameTa,
            material: pipelineSegments.material,
            diameterMm: pipelineSegments.diameterMm,
            lengthM: pipelineSegments.lengthM,
            installedYear: pipelineSegments.installedYear,
            nominalPressureBar: pipelineSegments.nominalPressureBar,
            conditionScore: pipelineSegments.conditionScore,
            geometryGeojson: pipelineSegments.geometryGeojson,
            isActive: pipelineSegments.isActive,
            hasPostgisGeom: hasGeomExpr,
            dataOrigin: pipelineSegments.dataOrigin,
          })
          .from(pipelineSegments)
          .innerJoin(distributionZones, eq(pipelineSegments.zoneId, distributionZones.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(pipelineSegments.segmentCode), asc(pipelineSegments.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          segmentCode: r.segmentCode,
          zoneId: r.zoneId,
          zoneCode: r.zoneCode,
          districtId: r.districtId,
          nameEn: r.nameEn,
          nameTa: r.nameTa,
          material: r.material as PipeMaterialCode,
          diameterMm: Number(r.diameterMm),
          lengthM: toNumber(r.lengthM),
          installedYear: r.installedYear ?? null,
          nominalPressureBar: toNumberOrNull(r.nominalPressureBar),
          conditionScore: toNumberOrNull(r.conditionScore),
          geometryGeojson: r.geometryGeojson ?? null,
          isActive: Boolean(r.isActive),
          hasPostgisGeom: Boolean(r.hasPostgisGeom),
          dataOrigin: r.dataOrigin,
        }));
        },
      );
    },

    async loadAssets(scope, filters = {}) {
      if (hasEmptyScope(scope)) return [];
      if (filters.ids && filters.ids.length === 0) return [];
      return executeWithSpatialRecovery(
        'load infrastructure assets',
        (c) => c.hasAssetGeom,
        async (caps) => {
          const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildZoneScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) conds.push(eq(infrastructureAssets.zoneId, filters.zoneId));
        if (filters.ids) conds.push(inArray(infrastructureAssets.id, [...filters.ids]));
        if (filters.dataOrigin) conds.push(eq(infrastructureAssets.dataOrigin, filters.dataOrigin));
        if (filters.assetType) conds.push(eq(infrastructureAssets.assetType, filters.assetType));
        if (filters.bbox) {
          const { minLng, minLat, maxLng, maxLat } = filters.bbox;
          if (caps.hasAssetGeom) {
            conds.push(
              sql`(
                (${infrastructureAssets}.geom IS NOT NULL AND ST_Intersects(${infrastructureAssets}.geom, ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)))
                OR (${infrastructureAssets}.geom IS NULL AND ${infrastructureAssets.lng} BETWEEN ${minLng} AND ${maxLng} AND ${infrastructureAssets.lat} BETWEEN ${minLat} AND ${maxLat})
              )`,
            );
          } else {
            conds.push(
              sql`${infrastructureAssets.lng} BETWEEN ${minLng} AND ${maxLng} AND ${infrastructureAssets.lat} BETWEEN ${minLat} AND ${maxLat}`,
            );
          }
        }

        const limit = resolveBoundedLimit(filters.limit, GIS_QUERY_LIMITS.assetsMax + 1);

        const hasGeomExpr = caps.hasAssetGeom
          ? sql<boolean>`${infrastructureAssets}.geom IS NOT NULL`
          : sql<boolean>`FALSE`;

        const rows = await db
          .select({
            id: infrastructureAssets.id,
            assetCode: infrastructureAssets.assetCode,
            zoneId: infrastructureAssets.zoneId,
            zoneCode: distributionZones.code,
            districtId: distributionZones.districtId,
            assetType: infrastructureAssets.assetType,
            nameEn: infrastructureAssets.nameEn,
            nameTa: infrastructureAssets.nameTa,
            capacityKl: infrastructureAssets.capacityKl,
            commissionedYear: infrastructureAssets.commissionedYear,
            operationalStatus: infrastructureAssets.operationalStatus,
            lat: infrastructureAssets.lat,
            lng: infrastructureAssets.lng,
            hasPostgisGeom: hasGeomExpr,
            dataOrigin: infrastructureAssets.dataOrigin,
          })
          .from(infrastructureAssets)
          .innerJoin(distributionZones, eq(infrastructureAssets.zoneId, distributionZones.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(infrastructureAssets.assetCode), asc(infrastructureAssets.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          assetCode: r.assetCode,
          zoneId: r.zoneId,
          zoneCode: r.zoneCode,
          districtId: r.districtId,
          assetType: r.assetType as GisAssetType,
          nameEn: r.nameEn,
          nameTa: r.nameTa,
          capacityKl: toNumberOrNull(r.capacityKl),
          commissionedYear: r.commissionedYear ?? null,
          operationalStatus: r.operationalStatus,
          lat: Number(r.lat),
          lng: Number(r.lng),
          hasPostgisGeom: Boolean(r.hasPostgisGeom),
          dataOrigin: r.dataOrigin,
        }));
        },
      );
    },

    async loadMeters(scope, filters = {}) {
      if (hasEmptyScope(scope)) return [];
      if (filters.ids && filters.ids.length === 0) return [];
      return executeWithSpatialRecovery(
        'load flow meters',
        (c) => c.hasMeterGeom,
        async (caps) => {
          const db = getDb();
        const conds: SQL[] = [];
        const scopeCond = buildZoneScopeCondition(scope);
        if (scopeCond) conds.push(scopeCond);
        if (filters.districtId) conds.push(eq(distributionZones.districtId, filters.districtId));
        if (filters.zoneId) conds.push(eq(flowMeters.zoneId, filters.zoneId));
        if (filters.ids) conds.push(inArray(flowMeters.id, [...filters.ids]));
        if (filters.dataOrigin) conds.push(eq(flowMeters.dataOrigin, filters.dataOrigin));
        if (filters.meterStatus) conds.push(eq(flowMeters.status, filters.meterStatus));
        if (filters.bbox) {
          const { minLng, minLat, maxLng, maxLat } = filters.bbox;
          if (caps.hasMeterGeom) {
            conds.push(
              sql`(
                (${flowMeters}.geom IS NOT NULL AND ST_Intersects(${flowMeters}.geom, ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)))
                OR (${flowMeters}.geom IS NULL AND ${flowMeters.lng} BETWEEN ${minLng} AND ${maxLng} AND ${flowMeters.lat} BETWEEN ${minLat} AND ${maxLat})
              )`,
            );
          } else {
            conds.push(
              sql`${flowMeters.lng} BETWEEN ${minLng} AND ${maxLng} AND ${flowMeters.lat} BETWEEN ${minLat} AND ${maxLat}`,
            );
          }
        }

        const limit = resolveBoundedLimit(filters.limit, GIS_QUERY_LIMITS.metersMax + 1);

        const hasGeomExpr = caps.hasMeterGeom
          ? sql<boolean>`${flowMeters}.geom IS NOT NULL`
          : sql<boolean>`FALSE`;

        const rows = await db
          .select({
            id: flowMeters.id,
            meterCode: flowMeters.meterCode,
            zoneId: flowMeters.zoneId,
            zoneCode: distributionZones.code,
            districtId: distributionZones.districtId,
            pipelineSegmentId: flowMeters.pipelineSegmentId,
            meterType: flowMeters.meterType,
            status: flowMeters.status,
            uncertaintyPct: flowMeters.uncertaintyPct,
            lastCalibratedAt: flowMeters.lastCalibratedAt,
            lat: flowMeters.lat,
            lng: flowMeters.lng,
            hasPostgisGeom: hasGeomExpr,
            dataOrigin: flowMeters.dataOrigin,
          })
          .from(flowMeters)
          .innerJoin(distributionZones, eq(flowMeters.zoneId, distributionZones.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(asc(flowMeters.meterCode), asc(flowMeters.id))
          .limit(limit);

        return rows.map((r) => ({
          id: r.id,
          meterCode: r.meterCode,
          zoneId: r.zoneId,
          zoneCode: r.zoneCode,
          districtId: r.districtId,
          pipelineSegmentId: r.pipelineSegmentId ?? null,
          meterType: r.meterType as GisMeterType,
          status: r.status as MeterOperationalStatus,
          uncertaintyPct: toNumber(r.uncertaintyPct),
          lastCalibratedAt: r.lastCalibratedAt ? String(r.lastCalibratedAt) : null,
          lat: Number(r.lat),
          lng: Number(r.lng),
          hasPostgisGeom: Boolean(r.hasPostgisGeom),
          dataOrigin: r.dataOrigin,
        }));
        },
      );
    },
  };
}

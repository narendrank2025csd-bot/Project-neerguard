import type { DataOrigin } from '../../shared/enums.ts';
import {
  GIS_INFRASTRUCTURE_LAYERS,
  GIS_MODULE_VERSION,
  TN_BOUNDS,
  bboxesIntersect,
  isInTamilNaduBounds,
  isInWgs84Range,
  parseBoundingBox,
  pointInBbox,
  resolveHotspotAnchor,
  validateGeoJsonGeometry,
  type BoundingBox,
  type GeoJsonLineString,
  type GeoJsonMultiPolygon,
  type GeoJsonPolygon,
  type GeographicAssetFeatureDto,
  type GeographicDataQualityIssueDto,
  type GeographicDataQualityQuery,
  type GeographicDataQualityResponseDto,
  type GeographicDistrictFeatureDto,
  type GeographicDistrictsQuery,
  type GeographicDistrictsResponseDto,
  type GeographicInfrastructureQuery,
  type GeographicInfrastructureResponseDto,
  type GeographicLeakageHotspotDto,
  type GeographicLeakageHotspotsQuery,
  type GeographicLeakageHotspotsResponseDto,
  type GeographicMeterFeatureDto,
  type GeographicOverviewDto,
  type GeographicOverviewQuery,
  type GeographicPipelineFeatureDto,
  type GeographicUnmappedItemDto,
  type GeographicWaterOverlayZoneDto,
  type GeographicWaterOverlaysQuery,
  type GeographicWaterOverlaysResponseDto,
  type GeographicZoneFeatureDto,
  type GeographicZonesQuery,
  type GeographicZonesResponseDto,
  type GisInfrastructureLayer,
  type GisWaterOverlayMetric,
} from '../../shared/geographic-intelligence.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import {
  deriveProvenanceView,
  type ProvenanceViewDto,
  type WaterIntelligenceQuery,
} from '../../shared/water-intelligence.ts';
import {
  GIS_QUERY_LIMITS,
  type GeographicStore,
} from '../db/repositories/geographic.repository.ts';
import { AppError } from '../middleware/error-handler.ts';
import type { LeakageIntelligenceService } from './leakage-intelligence.service.ts';
import type { WaterIntelligenceService } from './water-intelligence.service.ts';

function isSyntheticRow(origin: DataOrigin): boolean {
  return origin === 'SYNTHETIC_DEMO';
}

function buildGeoProvenance(
  origins: readonly DataOrigin[],
  calculationBasis: 'MEASURED' | 'DERIVED_BALANCE' | 'MODEL_ESTIMATE' = 'MEASURED',
): ProvenanceViewDto {
  return deriveProvenanceView({
    origins,
    calculationBasis,
  });
}

function parseLayers(raw?: string): Set<GisInfrastructureLayer> {
  if (!raw) return new Set(GIS_INFRASTRUCTURE_LAYERS);
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is GisInfrastructureLayer =>
      (GIS_INFRASTRUCTURE_LAYERS as readonly string[]).includes(s),
    );
  return new Set(parts.length > 0 ? parts : GIS_INFRASTRUCTURE_LAYERS);
}

function computeDefaultBounds(points: readonly [number, number][]): BoundingBox {
  if (points.length === 0) return { ...TN_BOUNDS };
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of points) {
    if (!isInWgs84Range(lng, lat)) continue;
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  if (!Number.isFinite(minLng)) return { ...TN_BOUNDS };
  const pad = 0.05;
  return {
    minLng: Math.max(-180, minLng - pad),
    minLat: Math.max(-90, minLat - pad),
    maxLng: Math.min(180, maxLng + pad),
    maxLat: Math.min(90, maxLat + pad),
  };
}

/**
 * Stage 9 Geographic Intelligence Service.
 * Reuses Stage 7 WaterIntelligenceService and Stage 8 LeakageIntelligenceService
 * directly without duplicating water balance, NRW, anomaly, or priority formulas.
 */
export class GeographicIntelligenceService {
  constructor(
    private readonly store: GeographicStore,
    private readonly waterIntelligenceService?: WaterIntelligenceService,
    private readonly leakageService?: LeakageIntelligenceService,
  ) {}

  private ensureConfigured(): void {
    if (!this.store.isConfigured) {
      throw new AppError(
        503,
        'DATABASE_NOT_CONFIGURED',
        'PostgreSQL is not configured. Geographic Intelligence refuses to render fabricated operational maps.',
      );
    }
  }

  async getOverview(
    scope: AccessScope,
    query: GeographicOverviewQuery,
  ): Promise<GeographicOverviewDto> {
    this.ensureConfigured();
    const filters = {
      districtId: query.districtId,
      zoneId: query.zoneId,
      dataOrigin: query.dataOrigin,
    };

    const [spatialEngine, overviewAgg, qualityAgg, leakageRes] = await Promise.all([
      this.store.detectSpatialEngine(),
      this.store.aggregateOverview(scope, filters),
      this.store.aggregateDataQuality(scope, filters),
      this.leakageService
        ? this.leakageService.getCases(scope, {
            districtId: query.districtId,
            zoneId: query.zoneId,
            dataOrigin: query.dataOrigin,
            sortBy: 'priorityScore',
            sortOrder: 'desc',
            page: 1,
            pageSize: 1,
          })
        : Promise.resolve(null),
    ]);

    const leakageHotspots = leakageRes ? leakageRes.pagination.total : 0;

    const qualityIssueCount =
      qualityAgg.districts.missingGeometry +
      qualityAgg.districts.outOfWgs84 +
      qualityAgg.districts.outOfTnBounds +
      qualityAgg.districts.missingPostgisGeom +
      qualityAgg.zones.missingGeometry +
      qualityAgg.zones.outOfWgs84 +
      qualityAgg.zones.outOfTnBounds +
      qualityAgg.zones.missingPostgisGeom +
      qualityAgg.pipelines.missingGeometry +
      qualityAgg.pipelines.missingPostgisGeom +
      qualityAgg.assets.outOfWgs84 +
      qualityAgg.assets.outOfTnBounds +
      qualityAgg.assets.missingPostgisGeom +
      qualityAgg.meters.outOfWgs84 +
      qualityAgg.meters.outOfTnBounds +
      qualityAgg.meters.missingPostgisGeom;

    const unmappedCount =
      overviewAgg.missingZoneBoundaries + overviewAgg.missingPipelineGeometries;

    const defaultBounds = overviewAgg.bounds
      ? computeDefaultBounds([
          [overviewAgg.bounds.minLng, overviewAgg.bounds.minLat],
          [overviewAgg.bounds.maxLng, overviewAgg.bounds.maxLat],
        ])
      : { ...TN_BOUNDS };

    return {
      moduleVersion: GIS_MODULE_VERSION,
      spatialEngine,
      defaultBounds,
      counts: {
        districts: overviewAgg.districts,
        zones: overviewAgg.zones,
        pipelines: overviewAgg.pipelines,
        assets: overviewAgg.assets,
        meters: overviewAgg.meters,
        leakageHotspots,
        unmappedCount,
        qualityIssueCount,
      },
      hasSchematicBoundaries: overviewAgg.hasSchematicBoundaries,
      provenance: buildGeoProvenance(overviewAgg.originsPresent, 'MEASURED'),
    };
  }

  async getDistricts(
    scope: AccessScope,
    query: GeographicDistrictsQuery,
  ): Promise<GeographicDistrictsResponseDto> {
    this.ensureConfigured();
    const bbox = query.bbox ? parseBoundingBox(query.bbox) ?? undefined : undefined;
    const includeBoundaries = query.includeBoundaries ?? true;
    const limit = query.limit ?? 50;

    const spatialEngine = await this.store.detectSpatialEngine();
    const fetchLimit =
      bbox && !spatialEngine.postgisInstalled
        ? GIS_QUERY_LIMITS.fallbackScanDistrictsMax
        : Math.min(limit + 1, GIS_QUERY_LIMITS.districtsMax + 1);

    const [districtRows, zoneCounts] = await Promise.all([
      this.store.loadDistricts(scope, {
        districtId: query.districtId,
        zoneId: query.zoneId,
        dataOrigin: query.dataOrigin,
        bbox,
        limit: fetchLimit,
      }),
      this.store.countZonesByDistrict(scope, {
        districtId: query.districtId,
        zoneId: query.zoneId,
        dataOrigin: query.dataOrigin,
      }),
    ]);

    const items: GeographicDistrictFeatureDto[] = [];
    const unmappedDistricts: GeographicUnmappedItemDto[] = [];

    for (const d of districtRows) {
      const hasValidCenter = isInWgs84Range(d.centerLng, d.centerLat);
      let validBoundary: GeoJsonPolygon | GeoJsonMultiPolygon | null = null;
      let boundaryBbox: BoundingBox | null = null;

      if (d.boundaryGeojson) {
        const validated = validateGeoJsonGeometry(d.boundaryGeojson, ['Polygon', 'MultiPolygon']);
        if (validated.valid && validated.geometry) {
          validBoundary = validated.geometry;
          boundaryBbox = validated.bbox;
        }
      }

      if (!hasValidCenter && !validBoundary) {
        unmappedDistricts.push({
          entityType: 'DISTRICT',
          entityId: d.id,
          entityCode: d.code,
          nameEn: d.nameEn,
          nameTa: d.nameTa,
          districtId: d.id,
          zoneId: null,
          reasonCode: 'INVALID_GEOJSON',
          reasonDetail: 'District has neither valid center coordinates nor a valid boundary polygon.',
          dataOrigin: d.dataOrigin,
        });
        continue;
      }

      if (bbox) {
        const inBbox =
          (boundaryBbox !== null && bboxesIntersect(boundaryBbox, bbox)) ||
          (hasValidCenter && pointInBbox(d.centerLng, d.centerLat, bbox));
        if (!inBbox) continue;
      }

      items.push({
        id: d.id,
        code: d.code,
        nameEn: d.nameEn,
        nameTa: d.nameTa,
        primaryUtilityCode: d.primaryUtilityCode,
        centerLat: d.centerLat,
        centerLng: d.centerLng,
        populationEst: d.populationEst,
        boundaryGeojson: includeBoundaries ? validBoundary : null,
        geometrySource: validBoundary ? 'BOUNDARY_GEOJSON' : 'CENTER_POINT_FALLBACK',
        isSchematicBoundary: validBoundary !== null && isSyntheticRow(d.dataOrigin),
        zoneCount: zoneCounts.get(d.id) ?? 0,
        hasPostgisGeom: d.hasPostgisGeom,
        dataOrigin: d.dataOrigin,
      });
    }

    const fallbackScanHitCap =
      Boolean(bbox && !spatialEngine.postgisInstalled) && districtRows.length >= fetchLimit;
    const truncated = items.length > limit || fallbackScanHitCap;
    const sliced = items.slice(0, limit);

    return {
      spatialEngine,
      items: sliced,
      unmappedDistricts,
      truncated,
      provenance: buildGeoProvenance(
        sliced.map((i) => i.dataOrigin),
        'MEASURED',
      ),
    };
  }

  async getZones(
    scope: AccessScope,
    query: GeographicZonesQuery,
  ): Promise<GeographicZonesResponseDto> {
    this.ensureConfigured();
    const bbox = query.bbox ? parseBoundingBox(query.bbox) ?? undefined : undefined;
    const limit = query.limit ?? 200;

    const spatialEngine = await this.store.detectSpatialEngine();
    const fetchLimit =
      bbox && !spatialEngine.postgisInstalled
        ? GIS_QUERY_LIMITS.fallbackScanZonesMax
        : Math.min(limit + 1, GIS_QUERY_LIMITS.zonesMax + 1);

    const zoneRows = await this.store.loadZones(scope, {
      districtId: query.districtId,
      zoneId: query.zoneId,
      dataOrigin: query.dataOrigin,
      includeInactive: query.includeInactive,
      bbox,
      limit: fetchLimit,
    });

    const items: GeographicZoneFeatureDto[] = [];
    const unmappedZones: GeographicUnmappedItemDto[] = [];

    for (const z of zoneRows) {
      const hasValidCenter = isInWgs84Range(z.centerLng, z.centerLat);
      let geometryStatus: 'VALID' | 'INVALID' | 'MISSING' = 'MISSING';
      let validPolygon: GeoJsonPolygon | null = null;
      let polyBbox: BoundingBox | null = null;

      if (z.boundaryGeojson) {
        const validated = validateGeoJsonGeometry(z.boundaryGeojson, ['Polygon']);
        if (validated.valid && validated.geometry) {
          geometryStatus = 'VALID';
          validPolygon = validated.geometry;
          polyBbox = validated.bbox;
        } else {
          geometryStatus = 'INVALID';
        }
      }

      if (!hasValidCenter && !validPolygon) {
        unmappedZones.push({
          entityType: 'ZONE',
          entityId: z.id,
          entityCode: z.code,
          nameEn: z.nameEn,
          nameTa: z.nameTa,
          districtId: z.districtId,
          zoneId: z.id,
          reasonCode: geometryStatus === 'INVALID' ? 'INVALID_GEOJSON' : 'MISSING_ZONE_BOUNDARY',
          reasonDetail: 'Distribution zone lacks valid boundary geometry and center coordinates.',
          dataOrigin: z.dataOrigin,
        });
        continue;
      }

      if (bbox) {
        const inBbox =
          (polyBbox !== null && bboxesIntersect(polyBbox, bbox)) ||
          (hasValidCenter && pointInBbox(z.centerLng, z.centerLat, bbox));
        if (!inBbox) continue;
      }

      items.push({
        id: z.id,
        code: z.code,
        nameEn: z.nameEn,
        nameTa: z.nameTa,
        districtId: z.districtId,
        districtCode: z.districtCode,
        districtNameEn: z.districtNameEn,
        districtNameTa: z.districtNameTa,
        adminUnitId: z.adminUnitId,
        areaSqkm: z.areaSqkm,
        estimatedPopulation: z.estimatedPopulation,
        estimatedConnections: z.estimatedConnections,
        meteredConnections: z.meteredConnections,
        targetSupplyMld: z.targetSupplyMld,
        centerLat: z.centerLat,
        centerLng: z.centerLng,
        boundaryGeojson: validPolygon,
        geometryStatus,
        isSchematicBoundary: validPolygon !== null && isSyntheticRow(z.dataOrigin),
        isActive: z.isActive,
        hasPostgisGeom: z.hasPostgisGeom,
        dataOrigin: z.dataOrigin,
      });
    }

    const fallbackScanHitCap =
      Boolean(bbox && !spatialEngine.postgisInstalled) && zoneRows.length >= fetchLimit;
    const truncated = items.length > limit || fallbackScanHitCap;
    const sliced = items.slice(0, limit);

    return {
      spatialEngine,
      items: sliced,
      unmappedZones,
      truncated,
      provenance: buildGeoProvenance(
        sliced.map((i) => i.dataOrigin),
        'MEASURED',
      ),
    };
  }

  async getInfrastructure(
    scope: AccessScope,
    query: GeographicInfrastructureQuery,
  ): Promise<GeographicInfrastructureResponseDto> {
    this.ensureConfigured();
    const bbox = query.bbox ? parseBoundingBox(query.bbox) ?? undefined : undefined;
    const limit = query.limit ?? 1000;
    const layers = parseLayers(query.layers);

    const spatialEngine = await this.store.detectSpatialEngine();
    const pipeFetchLimit =
      bbox && !spatialEngine.postgisInstalled
        ? GIS_QUERY_LIMITS.fallbackScanPipelinesMax
        : Math.min(limit + 1, GIS_QUERY_LIMITS.pipelinesMax + 1);
    const pointFetchLimit = Math.min(limit + 1, GIS_QUERY_LIMITS.assetsMax + 1);

    const [rawPipelines, rawAssets, rawMeters] = await Promise.all([
      layers.has('pipelines')
        ? this.store.loadPipelines(scope, {
            districtId: query.districtId,
            zoneId: query.zoneId,
            dataOrigin: query.dataOrigin,
            includeInactive: query.includeInactive,
            pipeMaterial: query.pipeMaterial,
            bbox,
            limit: pipeFetchLimit,
          })
        : Promise.resolve([]),
      layers.has('assets')
        ? this.store.loadAssets(scope, {
            districtId: query.districtId,
            zoneId: query.zoneId,
            dataOrigin: query.dataOrigin,
            assetType: query.assetType,
            bbox,
            limit: pointFetchLimit,
          })
        : Promise.resolve([]),
      layers.has('meters')
        ? this.store.loadMeters(scope, {
            districtId: query.districtId,
            zoneId: query.zoneId,
            dataOrigin: query.dataOrigin,
            meterStatus: query.meterStatus,
            bbox,
            limit: pointFetchLimit,
          })
        : Promise.resolve([]),
    ]);

    const pipelines: GeographicPipelineFeatureDto[] = [];
    const assets: GeographicAssetFeatureDto[] = [];
    const meters: GeographicMeterFeatureDto[] = [];
    const unmappedItems: GeographicUnmappedItemDto[] = [];

    for (const p of rawPipelines) {
      const validated = validateGeoJsonGeometry(p.geometryGeojson, ['LineString']);
      if (!validated.valid || !validated.geometry || !validated.bbox) {
        unmappedItems.push({
          entityType: 'PIPELINE',
          entityId: p.id,
          entityCode: p.segmentCode,
          nameEn: p.nameEn,
          nameTa: p.nameTa,
          districtId: p.districtId,
          zoneId: p.zoneId,
          reasonCode: validated.issues[0]?.code ?? 'MISSING_PIPELINE_GEOMETRY',
          reasonDetail: validated.issues[0]?.detail ?? 'Pipeline segment lacks valid LineString geometry.',
          dataOrigin: p.dataOrigin,
        });
        continue;
      }
      if (bbox && !bboxesIntersect(validated.bbox, bbox)) continue;
      pipelines.push({
        id: p.id,
        segmentCode: p.segmentCode,
        zoneId: p.zoneId,
        zoneCode: p.zoneCode,
        districtId: p.districtId,
        nameEn: p.nameEn,
        nameTa: p.nameTa,
        material: p.material,
        diameterMm: p.diameterMm,
        lengthM: p.lengthM,
        installedYear: p.installedYear,
        nominalPressureBar: p.nominalPressureBar,
        conditionScore: p.conditionScore,
        geometryGeojson: validated.geometry,
        isSchematicBoundary: isSyntheticRow(p.dataOrigin),
        isActive: p.isActive,
        hasPostgisGeom: p.hasPostgisGeom,
        dataOrigin: p.dataOrigin,
      });
    }

    for (const a of rawAssets) {
      if (!isInWgs84Range(a.lng, a.lat)) {
        unmappedItems.push({
          entityType: 'ASSET',
          entityId: a.id,
          entityCode: a.assetCode,
          nameEn: a.nameEn,
          nameTa: a.nameTa,
          districtId: a.districtId,
          zoneId: a.zoneId,
          reasonCode: 'OUT_OF_WGS84_RANGE',
          reasonDetail: 'Infrastructure asset coordinates are outside WGS84 range.',
          dataOrigin: a.dataOrigin,
        });
        continue;
      }
      if (bbox && !pointInBbox(a.lng, a.lat, bbox)) continue;
      assets.push({
        id: a.id,
        assetCode: a.assetCode,
        zoneId: a.zoneId,
        zoneCode: a.zoneCode,
        districtId: a.districtId,
        assetType: a.assetType,
        nameEn: a.nameEn,
        nameTa: a.nameTa,
        capacityKl: a.capacityKl,
        commissionedYear: a.commissionedYear,
        operationalStatus: a.operationalStatus,
        lat: a.lat,
        lng: a.lng,
        hasPostgisGeom: a.hasPostgisGeom,
        dataOrigin: a.dataOrigin,
      });
    }

    for (const m of rawMeters) {
      if (!isInWgs84Range(m.lng, m.lat)) {
        unmappedItems.push({
          entityType: 'METER',
          entityId: m.id,
          entityCode: m.meterCode,
          nameEn: m.meterCode,
          nameTa: m.meterCode,
          districtId: m.districtId,
          zoneId: m.zoneId,
          reasonCode: 'OUT_OF_WGS84_RANGE',
          reasonDetail: 'Flow meter coordinates are outside WGS84 range.',
          dataOrigin: m.dataOrigin,
        });
        continue;
      }
      if (bbox && !pointInBbox(m.lng, m.lat, bbox)) continue;
      meters.push({
        id: m.id,
        meterCode: m.meterCode,
        zoneId: m.zoneId,
        zoneCode: m.zoneCode,
        districtId: m.districtId,
        pipelineSegmentId: m.pipelineSegmentId,
        meterType: m.meterType,
        status: m.status,
        uncertaintyPct: m.uncertaintyPct,
        lastCalibratedAt: m.lastCalibratedAt,
        lat: m.lat,
        lng: m.lng,
        hasPostgisGeom: m.hasPostgisGeom,
        dataOrigin: m.dataOrigin,
      });
    }

    const pipeScanHitCap =
      Boolean(bbox && !spatialEngine.postgisInstalled) &&
      layers.has('pipelines') &&
      rawPipelines.length >= pipeFetchLimit;
    const pTrunc = pipelines.length > limit || pipeScanHitCap;
    const aTrunc = assets.length > limit;
    const mTrunc = meters.length > limit;

    const slicedPipelines = pipelines.slice(0, limit);
    const slicedAssets = assets.slice(0, limit);
    const slicedMeters = meters.slice(0, limit);

    return {
      spatialEngine,
      pipelines: slicedPipelines,
      assets: slicedAssets,
      meters: slicedMeters,
      unmappedItems,
      truncated: { pipelines: pTrunc, assets: aTrunc, meters: mTrunc },
      provenance: buildGeoProvenance(
        [
          ...slicedPipelines.map((p) => p.dataOrigin),
          ...slicedAssets.map((a) => a.dataOrigin),
          ...slicedMeters.map((m) => m.dataOrigin),
        ],
        'MEASURED',
      ),
    };
  }

  async getLeakageHotspots(
    scope: AccessScope,
    query: GeographicLeakageHotspotsQuery,
  ): Promise<GeographicLeakageHotspotsResponseDto> {
    this.ensureConfigured();
    if (!this.leakageService) {
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Leakage Intelligence service is not wired for geographic hotspots.',
      );
    }

    const bbox = query.bbox ? parseBoundingBox(query.bbox) ?? undefined : undefined;
    const limit = query.limit ?? 500;

    const [spatialEngine, casesRes] = await Promise.all([
      this.store.detectSpatialEngine(),
      this.leakageService.getCases(scope, {
        districtId: query.districtId,
        zoneId: query.zoneId,
        dataOrigin: query.dataOrigin,
        priorityBand: query.priorityBand,
        status: query.status,
        confirmedOnly: query.confirmedOnly,
        hasConflictOnly: query.hasConflictOnly,
        sortBy: 'priorityScore',
        sortOrder: 'desc',
        page: 1,
        pageSize: 100,
      }),
    ]);

    const referencedZoneIds = [...new Set(casesRes.items.map((c) => c.zoneId))];
    const referencedPipeIds = [
      ...new Set(
        casesRes.items.map((c) => c.pipelineSegmentId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const referencedMeterIds = [
      ...new Set(casesRes.items.map((c) => c.meterId).filter((id): id is string => Boolean(id))),
    ];

    const [zoneRows, pipelineRows, meterRows] =
      casesRes.items.length === 0
        ? [[], [], []]
        : await Promise.all([
            this.store.loadZones(scope, {
              ids: referencedZoneIds,
              includeInactive: true,
              limit: referencedZoneIds.length,
            }),
            referencedPipeIds.length > 0
              ? this.store.loadPipelines(scope, {
                  ids: referencedPipeIds,
                  includeInactive: true,
                  limit: referencedPipeIds.length,
                })
              : Promise.resolve([]),
            referencedMeterIds.length > 0
              ? this.store.loadMeters(scope, {
                  ids: referencedMeterIds,
                  limit: referencedMeterIds.length,
                })
              : Promise.resolve([]),
          ]);

    const zoneMap = new Map(zoneRows.map((z) => [z.id, z]));
    const pipeMap = new Map<string, GeoJsonLineString>();
    for (const p of pipelineRows) {
      const val = validateGeoJsonGeometry(p.geometryGeojson, ['LineString']);
      if (val.valid && val.geometry) pipeMap.set(p.id, val.geometry);
    }
    const meterMap = new Map(meterRows.map((m) => [m.id, m]));

    const items: GeographicLeakageHotspotDto[] = [];
    const unmappedHotspots: GeographicUnmappedItemDto[] = [];

    for (const c of casesRes.items) {
      const zone = zoneMap.get(c.zoneId);
      const meter = c.meterId ? meterMap.get(c.meterId) : undefined;
      const pipeGeom = c.pipelineSegmentId ? pipeMap.get(c.pipelineSegmentId) ?? null : null;

      const resolved = resolveHotspotAnchor({
        pipelineGeometry: pipeGeom,
        meterPoint: meter && isInWgs84Range(meter.lng, meter.lat) ? [meter.lng, meter.lat] : null,
        zoneCenter:
          zone && isInWgs84Range(zone.centerLng, zone.centerLat)
            ? [zone.centerLng, zone.centerLat]
            : null,
      });

      if (!resolved.mapped || !resolved.anchorPoint || !resolved.locationPrecision) {
        unmappedHotspots.push({
          entityType: 'LEAKAGE_HOTSPOT',
          entityId: c.id,
          entityCode: c.anomalyType,
          nameEn: `${c.zoneCode} — ${c.anomalyType}`,
          nameTa: `${c.zoneCode} — ${c.anomalyType}`,
          districtId: c.districtId,
          zoneId: c.zoneId,
          reasonCode: 'UNMAPPED_HOTSPOT',
          reasonDetail: resolved.unmappedReason ?? 'No valid geographic anchor.',
          dataOrigin: c.dataOrigin,
        });
        continue;
      }

      if (bbox && !pointInBbox(resolved.anchorPoint[0], resolved.anchorPoint[1], bbox)) {
        continue;
      }

      items.push({
        id: c.id,
        zoneId: c.zoneId,
        zoneCode: c.zoneCode,
        zoneNameEn: c.zoneNameEn,
        zoneNameTa: c.zoneNameTa,
        districtId: c.districtId,
        districtCode: c.districtCode,
        pipelineSegmentId: c.pipelineSegmentId,
        pipelineSegmentCode: c.pipelineSegmentCode,
        meterId: c.meterId,
        meterCode: c.meterCode,
        anomalyType: c.anomalyType,
        severity: c.severity,
        status: c.status,
        isConfirmedLeak: c.isConfirmedLeak,
        priorityScore: c.priorityScore,
        priorityBand: c.priorityBand,
        confidenceScore: c.confidenceScore,
        confidenceBand: c.confidenceBand,
        estimatedExcessKl: c.estimatedExcessKl,
        estimatedExcessCalculationBasis: c.estimatedExcessCalculationBasis,
        topCauseCategory: c.topCauseCategory,
        topCauseWeightPct: c.topCauseWeightPct,
        hasUnresolvedConflict: c.hasUnresolvedConflict,
        unresolvedConflictCount: c.unresolvedConflictCount,
        activeInspectionCode: c.activeInspectionCode,
        activeInspectionStatus: c.activeInspectionStatus,
        detectedAt: c.detectedAt,
        locationPrecision: resolved.locationPrecision,
        anchorPoint: resolved.anchorPoint,
        anchorGeometry: resolved.anchorGeometry,
        dataOrigin: c.dataOrigin,
      });
    }

    const truncated = items.length > limit || casesRes.pagination.totalPages > 1;
    const sliced = items.slice(0, limit);

    return {
      spatialEngine,
      items: sliced,
      unmappedHotspots,
      truncated,
      provenance: buildGeoProvenance(
        sliced.map((i) => i.dataOrigin),
        'MODEL_ESTIMATE',
      ),
    };
  }

  async getWaterOverlays(
    scope: AccessScope,
    query: GeographicWaterOverlaysQuery,
  ): Promise<GeographicWaterOverlaysResponseDto> {
    this.ensureConfigured();
    if (!this.waterIntelligenceService) {
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Water Intelligence service is not wired for geographic overlays.',
      );
    }

    const bbox = query.bbox ? parseBoundingBox(query.bbox) ?? undefined : undefined;
    const metric: GisWaterOverlayMetric = query.metric ?? 'NRW_PCT';

    const wiQuery: WaterIntelligenceQuery = {
      startDate: query.startDate,
      endDate: query.endDate,
      districtId: query.districtId,
      zoneId: query.zoneId,
      dataOrigin: query.dataOrigin,
      calculationVersion: 'IWA-TS-1.0.0',
    };

    const spatialEngine = await this.store.detectSpatialEngine();
    const zoneFetchLimit =
      bbox && !spatialEngine.postgisInstalled
        ? GIS_QUERY_LIMITS.fallbackScanZonesMax
        : GIS_QUERY_LIMITS.zonesMax + 1;

    const [zoneRows, distRes, nrwRes] = await Promise.all([
      this.store.loadZones(scope, {
        districtId: query.districtId,
        zoneId: query.zoneId,
        dataOrigin: query.dataOrigin,
        bbox,
        limit: zoneFetchLimit,
      }),
      this.waterIntelligenceService.getDistribution(scope, wiQuery),
      this.waterIntelligenceService.getNrw(scope, wiQuery),
    ]);

    const distByZone = new Map(distRes.zones.map((z) => [z.zoneId, z]));
    const nrwByZone = new Map(nrwRes.zones.map((z) => [z.zoneId, z]));

    const items: GeographicWaterOverlayZoneDto[] = [];
    const unmappedZones: GeographicUnmappedItemDto[] = [];

    for (const z of zoneRows) {
      const val = z.boundaryGeojson
        ? validateGeoJsonGeometry(z.boundaryGeojson, ['Polygon'])
        : null;
      const validPoly = val && val.valid ? val.geometry : null;
      const hasValidCenter = isInWgs84Range(z.centerLng, z.centerLat);

      if (!validPoly && !hasValidCenter) {
        unmappedZones.push({
          entityType: 'ZONE',
          entityId: z.id,
          entityCode: z.code,
          nameEn: z.nameEn,
          nameTa: z.nameTa,
          districtId: z.districtId,
          zoneId: z.id,
          reasonCode: 'MISSING_ZONE_BOUNDARY',
          reasonDetail: 'Zone cannot be displayed on water overlay without valid geometry.',
          dataOrigin: z.dataOrigin,
        });
        continue;
      }

      if (bbox) {
        const inBbox =
          (val?.bbox && bboxesIntersect(val.bbox, bbox)) ||
          (hasValidCenter && pointInBbox(z.centerLng, z.centerLat, bbox));
        if (!inBbox) continue;
      }

      const distRow = distByZone.get(z.id);
      const nrwRow = nrwByZone.get(z.id);

      items.push({
        zoneId: z.id,
        zoneCode: z.code,
        zoneNameEn: z.nameEn,
        zoneNameTa: z.nameTa,
        districtId: z.districtId,
        districtCode: z.districtCode,
        centerLat: z.centerLat,
        centerLng: z.centerLng,
        boundaryGeojson: validPoly,
        isSchematicBoundary: validPoly !== null && isSyntheticRow(z.dataOrigin),
        sivKl: nrwRow?.sivKl ?? distRow?.sivKl ?? null,
        sivMld: distRow?.sivMld ?? null,
        targetSupplyMld: distRow?.targetSupplyMld ?? z.targetSupplyMld ?? null,
        targetAttainmentPct: distRow?.targetSupplyAttainmentPct ?? null,
        nrwPct: nrwRow?.nrwPct ?? null,
        ufwPct: nrwRow?.ufwPct ?? null,
        estimatedResidualRealLossKl: nrwRow?.estimatedResidualRealLossKl ?? null,
        hasNegativeResidual: nrwRow?.hasOverAccountedAnomaly ?? false,
        completenessPct: nrwRow?.dataCompletenessPct ?? distRow?.dataCompletenessPct ?? null,
        confidenceBand: nrwRow?.confidenceBand ?? null,
        balanceStatus: nrwRow?.sivStatus ?? distRow?.sivStatus ?? null,
        calculationBasis: 'DERIVED_BALANCE',
        dataOrigin: z.dataOrigin,
      });
    }

    const periodStart = distRes.zones[0]?.periodStart ?? query.startDate ?? null;
    const periodEnd = distRes.zones[0]?.periodEnd ?? query.endDate ?? null;

    const truncated = zoneRows.length >= zoneFetchLimit;
    const slicedItems = items.slice(0, GIS_QUERY_LIMITS.zonesMax);

    return {
      spatialEngine,
      metric,
      periodStart,
      periodEnd,
      items: slicedItems,
      unmappedZones,
      truncated,
      provenance: nrwRes.provenance,
    };
  }

  async getDataQuality(
    scope: AccessScope,
    query: GeographicDataQualityQuery,
  ): Promise<GeographicDataQualityResponseDto> {
    this.ensureConfigured();
    const inspectLimit = GIS_QUERY_LIMITS.dataQualityInspectPerTable;
    const filters = {
      districtId: query.districtId,
      zoneId: query.zoneId,
      dataOrigin: query.dataOrigin,
      includeInactive: true,
      limit: inspectLimit,
    };

    const [spatialEngine, agg, districtRows, zoneRows, pipelineRows, assetRows, meterRows] =
      await Promise.all([
        this.store.detectSpatialEngine(),
        this.store.aggregateDataQuality(scope, {
          districtId: query.districtId,
          zoneId: query.zoneId,
          dataOrigin: query.dataOrigin,
        }),
        this.store.loadDistricts(scope, filters),
        this.store.loadZones(scope, filters),
        this.store.loadPipelines(scope, filters),
        this.store.loadAssets(scope, filters),
        this.store.loadMeters(scope, filters),
      ]);

    const issues: GeographicDataQualityIssueDto[] = [];
    let validCount = 0;
    let warningCount = 0;
    let invalidCount = 0;
    let missingDistrictBoundaries = 0;
    let missingZoneBoundaries = 0;
    let missingPipelineGeometries = 0;
    let missingPostgisGeomCount = 0;
    let unmappedAnomaliesCount = 0;
    let zoneCentroidFallbackCount = 0;

    // Districts
    for (const d of districtRows) {
      let rowHadError = false;
      let rowHadWarn = false;
      if (!isInWgs84Range(d.centerLng, d.centerLat)) {
        rowHadError = true;
        issues.push({
          entityType: 'DISTRICT',
          entityId: d.id,
          entityCode: d.code,
          districtId: d.id,
          zoneId: null,
          severity: 'ERROR',
          code: 'OUT_OF_WGS84_RANGE',
          detail: 'District center coordinates are outside valid WGS84 range.',
          dataOrigin: d.dataOrigin,
        });
      } else if (!isInTamilNaduBounds(d.centerLng, d.centerLat)) {
        rowHadWarn = true;
        issues.push({
          entityType: 'DISTRICT',
          entityId: d.id,
          entityCode: d.code,
          districtId: d.id,
          zoneId: null,
          severity: 'WARNING',
          code: 'OUT_OF_TN_BOUNDS',
          detail: 'District center coordinates fall outside Tamil Nadu bounding box.',
          dataOrigin: d.dataOrigin,
        });
      }

      if (!d.boundaryGeojson) {
        missingDistrictBoundaries += 1;
        rowHadWarn = true;
        issues.push({
          entityType: 'DISTRICT',
          entityId: d.id,
          entityCode: d.code,
          districtId: d.id,
          zoneId: null,
          severity: 'WARNING',
          code: 'MISSING_DISTRICT_BOUNDARY',
          detail: 'District boundary_geojson is NULL; rendered as center point fallback only.',
          dataOrigin: d.dataOrigin,
        });
      } else {
        const res = validateGeoJsonGeometry(d.boundaryGeojson, ['Polygon', 'MultiPolygon']);
        for (const iss of res.issues) {
          if (iss.severity === 'ERROR') rowHadError = true;
          else rowHadWarn = true;
          issues.push({
            entityType: 'DISTRICT',
            entityId: d.id,
            entityCode: d.code,
            districtId: d.id,
            zoneId: null,
            severity: iss.severity,
            code: iss.code,
            detail: iss.detail,
            dataOrigin: d.dataOrigin,
          });
        }
        if (spatialEngine.postgisInstalled && !d.hasPostgisGeom) {
          missingPostgisGeomCount += 1;
          rowHadWarn = true;
          issues.push({
            entityType: 'DISTRICT',
            entityId: d.id,
            entityCode: d.code,
            districtId: d.id,
            zoneId: null,
            severity: 'INFO',
            code: 'POSTGIS_GEOM_NULL',
            detail: 'District boundary_geojson exists but PostGIS geom column is NULL.',
            dataOrigin: d.dataOrigin,
          });
        }
      }

      if (rowHadError) invalidCount += 1;
      else if (rowHadWarn) warningCount += 1;
      else validCount += 1;
    }

    // Zones
    for (const z of zoneRows) {
      let rowHadError = false;
      let rowHadWarn = false;
      if (!z.boundaryGeojson) {
        missingZoneBoundaries += 1;
        rowHadError = true;
        issues.push({
          entityType: 'ZONE',
          entityId: z.id,
          entityCode: z.code,
          districtId: z.districtId,
          zoneId: z.id,
          severity: 'ERROR',
          code: 'MISSING_ZONE_BOUNDARY',
          detail: 'Zone boundary_geojson is missing.',
          dataOrigin: z.dataOrigin,
        });
      } else {
        const res = validateGeoJsonGeometry(z.boundaryGeojson, ['Polygon']);
        for (const iss of res.issues) {
          if (iss.severity === 'ERROR') rowHadError = true;
          else rowHadWarn = true;
          issues.push({
            entityType: 'ZONE',
            entityId: z.id,
            entityCode: z.code,
            districtId: z.districtId,
            zoneId: z.id,
            severity: iss.severity,
            code: iss.code,
            detail: iss.detail,
            dataOrigin: z.dataOrigin,
          });
        }
      }
      if (spatialEngine.postgisInstalled && !z.hasPostgisGeom) {
        missingPostgisGeomCount += 1;
        rowHadWarn = true;
        issues.push({
          entityType: 'ZONE',
          entityId: z.id,
          entityCode: z.code,
          districtId: z.districtId,
          zoneId: z.id,
          severity: 'INFO',
          code: 'POSTGIS_GEOM_NULL',
          detail: 'PostGIS geom column is NULL for this zone; run migration 0006.',
          dataOrigin: z.dataOrigin,
        });
      }
      if (rowHadError) invalidCount += 1;
      else if (rowHadWarn) warningCount += 1;
      else validCount += 1;
    }

    // Pipelines
    const validPipeIds = new Set<string>();
    for (const p of pipelineRows) {
      let rowHadError = false;
      let rowHadWarn = false;
      if (!p.geometryGeojson) {
        missingPipelineGeometries += 1;
        rowHadError = true;
        issues.push({
          entityType: 'PIPELINE',
          entityId: p.id,
          entityCode: p.segmentCode,
          districtId: p.districtId,
          zoneId: p.zoneId,
          severity: 'ERROR',
          code: 'MISSING_PIPELINE_GEOMETRY',
          detail: 'Pipeline segment geometry_geojson is missing.',
          dataOrigin: p.dataOrigin,
        });
      } else {
        const res = validateGeoJsonGeometry(p.geometryGeojson, ['LineString']);
        if (res.valid) validPipeIds.add(p.id);
        for (const iss of res.issues) {
          if (iss.severity === 'ERROR') rowHadError = true;
          else rowHadWarn = true;
          issues.push({
            entityType: 'PIPELINE',
            entityId: p.id,
            entityCode: p.segmentCode,
            districtId: p.districtId,
            zoneId: p.zoneId,
            severity: iss.severity,
            code: iss.code,
            detail: iss.detail,
            dataOrigin: p.dataOrigin,
          });
        }
      }
      if (spatialEngine.postgisInstalled && !p.hasPostgisGeom) {
        missingPostgisGeomCount += 1;
        rowHadWarn = true;
        issues.push({
          entityType: 'PIPELINE',
          entityId: p.id,
          entityCode: p.segmentCode,
          districtId: p.districtId,
          zoneId: p.zoneId,
          severity: 'INFO',
          code: 'POSTGIS_GEOM_NULL',
          detail: 'PostGIS geom column is NULL for this pipeline segment; run migration 0006.',
          dataOrigin: p.dataOrigin,
        });
      }
      if (rowHadError) invalidCount += 1;
      else if (rowHadWarn) warningCount += 1;
      else validCount += 1;
    }

    // Assets
    for (const a of assetRows) {
      let rowHadError = false;
      let rowHadWarn = false;
      if (!isInWgs84Range(a.lng, a.lat)) {
        rowHadError = true;
        issues.push({
          entityType: 'ASSET',
          entityId: a.id,
          entityCode: a.assetCode,
          districtId: a.districtId,
          zoneId: a.zoneId,
          severity: 'ERROR',
          code: 'OUT_OF_WGS84_RANGE',
          detail: 'Asset coordinates fall outside WGS84 bounds.',
          dataOrigin: a.dataOrigin,
        });
      } else if (!isInTamilNaduBounds(a.lng, a.lat)) {
        rowHadWarn = true;
        issues.push({
          entityType: 'ASSET',
          entityId: a.id,
          entityCode: a.assetCode,
          districtId: a.districtId,
          zoneId: a.zoneId,
          severity: 'WARNING',
          code: 'OUT_OF_TN_BOUNDS',
          detail: 'Asset coordinates fall outside Tamil Nadu bounding box.',
          dataOrigin: a.dataOrigin,
        });
      }
      if (spatialEngine.postgisInstalled && !a.hasPostgisGeom) {
        missingPostgisGeomCount += 1;
        rowHadWarn = true;
        issues.push({
          entityType: 'ASSET',
          entityId: a.id,
          entityCode: a.assetCode,
          districtId: a.districtId,
          zoneId: a.zoneId,
          severity: 'INFO',
          code: 'POSTGIS_GEOM_NULL',
          detail: 'PostGIS geom column is NULL for this asset.',
          dataOrigin: a.dataOrigin,
        });
      }
      if (rowHadError) invalidCount += 1;
      else if (rowHadWarn) warningCount += 1;
      else validCount += 1;
    }

    // Meters
    const validMeterMap = new Map<string, [number, number]>();
    for (const m of meterRows) {
      let rowHadError = false;
      let rowHadWarn = false;
      if (!isInWgs84Range(m.lng, m.lat)) {
        rowHadError = true;
        issues.push({
          entityType: 'METER',
          entityId: m.id,
          entityCode: m.meterCode,
          districtId: m.districtId,
          zoneId: m.zoneId,
          severity: 'ERROR',
          code: 'OUT_OF_WGS84_RANGE',
          detail: 'Meter coordinates fall outside WGS84 bounds.',
          dataOrigin: m.dataOrigin,
        });
      } else {
        validMeterMap.set(m.id, [m.lng, m.lat]);
        if (!isInTamilNaduBounds(m.lng, m.lat)) {
          rowHadWarn = true;
          issues.push({
            entityType: 'METER',
            entityId: m.id,
            entityCode: m.meterCode,
            districtId: m.districtId,
            zoneId: m.zoneId,
            severity: 'WARNING',
            code: 'OUT_OF_TN_BOUNDS',
            detail: 'Meter coordinates fall outside Tamil Nadu bounding box.',
            dataOrigin: m.dataOrigin,
          });
        }
      }
      if (spatialEngine.postgisInstalled && !m.hasPostgisGeom) {
        missingPostgisGeomCount += 1;
        rowHadWarn = true;
        issues.push({
          entityType: 'METER',
          entityId: m.id,
          entityCode: m.meterCode,
          districtId: m.districtId,
          zoneId: m.zoneId,
          severity: 'INFO',
          code: 'POSTGIS_GEOM_NULL',
          detail: 'PostGIS geom column is NULL for this meter.',
          dataOrigin: m.dataOrigin,
        });
      }
      if (rowHadError) invalidCount += 1;
      else if (rowHadWarn) warningCount += 1;
      else validCount += 1;
    }

    // Leakage anomaly spatial anchor quality
    if (this.leakageService) {
      const zoneCenterMap = new Map(
        zoneRows
          .filter((z) => isInWgs84Range(z.centerLng, z.centerLat))
          .map((z) => [z.id, [z.centerLng, z.centerLat] as [number, number]]),
      );
      const casesRes = await this.leakageService.getCases(scope, {
        districtId: query.districtId,
        zoneId: query.zoneId,
        dataOrigin: query.dataOrigin,
        sortBy: 'priorityScore',
        sortOrder: 'desc',
        page: 1,
        pageSize: 100,
      });

      for (const c of casesRes.items) {
        const hasPipe = Boolean(c.pipelineSegmentId && validPipeIds.has(c.pipelineSegmentId));
        const meterPoint = c.meterId ? validMeterMap.get(c.meterId) ?? null : null;
        const zoneCenter = zoneCenterMap.get(c.zoneId) ?? null;
        if (!hasPipe && !meterPoint && !zoneCenter) {
          unmappedAnomaliesCount += 1;
          issues.push({
            entityType: 'LEAKAGE_HOTSPOT',
            entityId: c.id,
            entityCode: c.anomalyType,
            districtId: c.districtId,
            zoneId: c.zoneId,
            severity: 'ERROR',
            code: 'UNMAPPED_HOTSPOT',
            detail: 'Leakage anomaly has no valid pipeline, meter, or zone centroid anchor.',
            dataOrigin: c.dataOrigin,
          });
        } else if (!hasPipe && !meterPoint && zoneCenter) {
          zoneCentroidFallbackCount += 1;
          issues.push({
            entityType: 'LEAKAGE_HOTSPOT',
            entityId: c.id,
            entityCode: c.anomalyType,
            districtId: c.districtId,
            zoneId: c.zoneId,
            severity: 'INFO',
            code: 'ZONE_CENTROID_FALLBACK',
            detail: 'Leakage anomaly lacks pipeline and meter coordinates; placed at zone centroid.',
            dataOrigin: c.dataOrigin,
          });
        }
      }
    }

    const exactTotalChecked =
      agg.districts.total +
      agg.zones.total +
      agg.pipelines.total +
      agg.assets.total +
      agg.meters.total;

    const totalChecked =
      exactTotalChecked > 0
        ? exactTotalChecked
        : districtRows.length +
          zoneRows.length +
          pipelineRows.length +
          assetRows.length +
          meterRows.length;

    const truncated =
      agg.districts.total > districtRows.length ||
      agg.zones.total > zoneRows.length ||
      agg.pipelines.total > pipelineRows.length ||
      agg.assets.total > assetRows.length ||
      agg.meters.total > meterRows.length;

    const allOrigins: DataOrigin[] = [
      ...agg.districts.originsPresent,
      ...agg.zones.originsPresent,
      ...agg.pipelines.originsPresent,
      ...agg.assets.originsPresent,
      ...agg.meters.originsPresent,
      ...districtRows.map((d) => d.dataOrigin),
      ...zoneRows.map((z) => z.dataOrigin),
      ...pipelineRows.map((p) => p.dataOrigin),
      ...assetRows.map((a) => a.dataOrigin),
      ...meterRows.map((m) => m.dataOrigin),
    ];

    return {
      spatialEngine,
      summary: {
        totalChecked,
        validCount,
        warningCount,
        invalidCount,
        missingDistrictBoundaries: Math.max(
          missingDistrictBoundaries,
          agg.districts.missingGeometry,
        ),
        missingZoneBoundaries: Math.max(missingZoneBoundaries, agg.zones.missingGeometry),
        missingPipelineGeometries: Math.max(
          missingPipelineGeometries,
          agg.pipelines.missingGeometry,
        ),
        missingPostgisGeomCount: Math.max(
          missingPostgisGeomCount,
          agg.districts.missingPostgisGeom +
            agg.zones.missingPostgisGeom +
            agg.pipelines.missingPostgisGeom +
            agg.assets.missingPostgisGeom +
            agg.meters.missingPostgisGeom,
        ),
        unmappedAnomaliesCount,
        zoneCentroidFallbackCount,
      },
      issues,
      truncated,
      provenance: buildGeoProvenance(allOrigins, 'MEASURED'),
    };
  }
}

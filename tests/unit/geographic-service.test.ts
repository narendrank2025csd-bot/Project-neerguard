import { describe, expect, it, vi } from 'vitest';
import {
  GIS_QUERY_LIMITS,
  createDatabaseGeographicStore,
  type GeographicLoadFilters,
  type GeographicStore,
  type StoredAssetGeoRow,
  type StoredDistrictGeoRow,
  type StoredMeterGeoRow,
  type StoredPipelineGeoRow,
  type StoredZoneGeoRow,
} from '../../server/db/repositories/geographic.repository.ts';
import type { NeerguardDatabase } from '../../server/db/index.ts';
import { GeographicIntelligenceService } from '../../server/services/geographic-intelligence.service.ts';
import type { LeakageIntelligenceService } from '../../server/services/leakage-intelligence.service.ts';
import type { WaterIntelligenceService } from '../../server/services/water-intelligence.service.ts';
import { bboxesIntersect, pointInBbox, validateGeoJsonGeometry } from '../../shared/geographic-intelligence.ts';
import type { AccessScope } from '../../shared/permissions.ts';

const DIST_1 = '11111111-1111-4111-8111-111111111111';
const ZONE_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ZONE_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const PIPE_1 = 'pppppppp-pppp-4ppp-8ppp-ppppppppppp1';
const METER_1 = 'mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmm1';

const STATEWIDE_SCOPE: AccessScope = {
  hasStatewideRead: true,
  districtIds: [],
  zoneIds: [],
};

const SCOPED_SCOPE: AccessScope = {
  hasStatewideRead: false,
  districtIds: [DIST_1],
  zoneIds: [ZONE_1],
};

const EMPTY_SCOPE: AccessScope = {
  hasStatewideRead: false,
  districtIds: [],
  zoneIds: [],
};

function isEmpty(scope: AccessScope): boolean {
  return !scope.hasStatewideRead && scope.districtIds.length === 0 && scope.zoneIds.length === 0;
}

function makeFixtureData(postgisInstalled: boolean) {
  const districts: StoredDistrictGeoRow[] = [
    {
      id: DIST_1,
      code: 'TN-CHE',
      nameEn: 'Chennai',
      nameTa: 'சென்னை',
      primaryUtilityCode: 'CMWSSB',
      centerLat: 13.0827,
      centerLng: 80.2707,
      populationEst: 7000000,
      boundaryGeojson: null,
      hasPostgisGeom: false,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const zones: StoredZoneGeoRow[] = [
    {
      id: ZONE_1,
      code: 'DMA-CHE-01',
      nameEn: 'Royapuram North',
      nameTa: 'ராயபுரம் வடக்கு',
      districtId: DIST_1,
      districtCode: 'TN-CHE',
      districtNameEn: 'Chennai',
      districtNameTa: 'சென்னை',
      adminUnitId: 'adm-1',
      areaSqkm: 4.5,
      estimatedConnections: 3200,
      meteredConnections: 2400,
      estimatedPopulation: 45000,
      targetSupplyMld: 6.5,
      centerLat: 13.11,
      centerLng: 80.29,
      boundaryGeojson: {
        type: 'Polygon',
        coordinates: [
          [
            [80.27, 13.09],
            [80.31, 13.09],
            [80.31, 13.13],
            [80.27, 13.13],
            [80.27, 13.09],
          ],
        ],
      },
      isActive: true,
      hasPostgisGeom: postgisInstalled,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
    {
      id: ZONE_2,
      code: 'DMA-CHE-BAD',
      nameEn: 'Corrupt Boundary Zone',
      nameTa: 'தவறான எல்லை மண்டலம்',
      districtId: DIST_1,
      districtCode: 'TN-CHE',
      districtNameEn: 'Chennai',
      districtNameTa: 'சென்னை',
      adminUnitId: 'adm-2',
      areaSqkm: 2.0,
      estimatedConnections: 1000,
      meteredConnections: 800,
      estimatedPopulation: 15000,
      targetSupplyMld: 3.0,
      centerLat: 13.05,
      centerLng: 80.25,
      boundaryGeojson: {
        type: 'Polygon',
        coordinates: [
          [
            [80.24, 13.04],
            [80.26, 13.04],
            [80.26, 13.06],
            [80.24, 13.06],
          ],
        ],
      },
      isActive: true,
      hasPostgisGeom: false,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const pipelines: StoredPipelineGeoRow[] = [
    {
      id: PIPE_1,
      segmentCode: 'PIPE-CHE-01',
      zoneId: ZONE_1,
      zoneCode: 'DMA-CHE-01',
      districtId: DIST_1,
      nameEn: 'North Feeder Main',
      nameTa: 'வடக்கு பிரதான குழாய்',
      material: 'DI',
      diameterMm: 300,
      lengthM: 1200,
      installedYear: 2012,
      nominalPressureBar: 3.5,
      conditionScore: 62,
      geometryGeojson: {
        type: 'LineString',
        coordinates: [
          [80.28, 13.10],
          [80.30, 13.12],
        ],
      },
      isActive: true,
      hasPostgisGeom: postgisInstalled,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const assets: StoredAssetGeoRow[] = [
    {
      id: 'asset-1',
      assetCode: 'OHT-CHE-01',
      zoneId: ZONE_1,
      zoneCode: 'DMA-CHE-01',
      districtId: DIST_1,
      assetType: 'OVERHEAD_TANK',
      nameEn: 'Royapuram OHT',
      nameTa: 'ராயபுரம் தொட்டி',
      capacityKl: 1500,
      commissionedYear: 2009,
      operationalStatus: 'ACTIVE',
      lat: 13.112,
      lng: 80.291,
      hasPostgisGeom: postgisInstalled,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  const meters: StoredMeterGeoRow[] = [
    {
      id: METER_1,
      meterCode: 'MTR-CHE-01',
      zoneId: ZONE_1,
      zoneCode: 'DMA-CHE-01',
      districtId: DIST_1,
      pipelineSegmentId: PIPE_1,
      meterType: 'DMA_INLET',
      status: 'ACTIVE',
      uncertaintyPct: 2.0,
      lastCalibratedAt: '2026-06-01T00:00:00Z',
      lat: 13.105,
      lng: 80.285,
      hasPostgisGeom: postgisInstalled,
      dataOrigin: 'SYNTHETIC_DEMO',
    },
  ];
  return { districts, zones, pipelines, assets, meters };
}

function makeStore(postgisInstalled = false) {
  const data = makeFixtureData(postgisInstalled);
  const spies = {
    aggregateOverview: vi.fn(),
    aggregateDataQuality: vi.fn(),
    countZonesByDistrict: vi.fn(),
    loadDistricts: vi.fn(),
    loadZones: vi.fn(),
    loadPipelines: vi.fn(),
    loadAssets: vi.fn(),
    loadMeters: vi.fn(),
  };

  const applyIds = <T extends { id: string }>(rows: T[], filters?: GeographicLoadFilters) =>
    filters?.ids ? rows.filter((r) => filters.ids!.includes(r.id)) : rows;

  const applyLimit = <T>(rows: T[], filters?: GeographicLoadFilters) =>
    filters?.limit ? rows.slice(0, filters.limit) : rows;

  const store: GeographicStore = {
    isConfigured: true,
    async detectSpatialEngine() {
      return {
        mode: postgisInstalled ? 'POSTGIS' : 'FALLBACK_GEOJSON',
        postgisInstalled,
        postgisVersion: postgisInstalled ? '3.4.2' : null,
        srid: 4326,
      };
    },
    async countZonesByDistrict(scope) {
      spies.countZonesByDistrict(scope);
      if (isEmpty(scope)) return new Map();
      const map = new Map<string, number>();
      for (const z of data.zones) {
        map.set(z.districtId, (map.get(z.districtId) ?? 0) + 1);
      }
      return map;
    },
    async aggregateOverview(scope, filters) {
      spies.aggregateOverview(scope, filters);
      if (isEmpty(scope)) {
        return {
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
      }
      return {
        districts: data.districts.length,
        zones: data.zones.length,
        pipelines: data.pipelines.length,
        assets: data.assets.length,
        meters: data.meters.length,
        missingDistrictBoundaries: 1,
        missingZoneBoundaries: 0,
        missingPipelineGeometries: 0,
        missingPostgisGeomCount: postgisInstalled ? 1 : 0,
        hasSchematicBoundaries: true,
        bounds: { minLng: 80.25, minLat: 13.05, maxLng: 80.29, maxLat: 13.11 },
        originsPresent: ['SYNTHETIC_DEMO'],
      };
    },
    async aggregateDataQuality(scope, filters) {
      spies.aggregateDataQuality(scope, filters);
      if (isEmpty(scope)) {
        const zero = {
          total: 0,
          missingGeometry: 0,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: 0,
          originsPresent: [],
        };
        return { districts: zero, zones: zero, pipelines: zero, assets: zero, meters: zero };
      }
      return {
        districts: {
          total: data.districts.length,
          missingGeometry: 1,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: 0,
          originsPresent: ['SYNTHETIC_DEMO'],
        },
        zones: {
          total: data.zones.length,
          missingGeometry: 0,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: postgisInstalled ? 1 : 0,
          originsPresent: ['SYNTHETIC_DEMO'],
        },
        pipelines: {
          total: data.pipelines.length,
          missingGeometry: 0,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: 0,
          originsPresent: ['SYNTHETIC_DEMO'],
        },
        assets: {
          total: data.assets.length,
          missingGeometry: 0,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: 0,
          originsPresent: ['SYNTHETIC_DEMO'],
        },
        meters: {
          total: data.meters.length,
          missingGeometry: 0,
          outOfWgs84: 0,
          outOfTnBounds: 0,
          missingPostgisGeom: 0,
          originsPresent: ['SYNTHETIC_DEMO'],
        },
      };
    },
    async loadDistricts(scope, filters) {
      spies.loadDistricts(scope, filters);
      if (isEmpty(scope)) return [];
      return applyLimit(applyIds(data.districts, filters), filters);
    },
    async loadZones(scope, filters) {
      spies.loadZones(scope, filters);
      if (isEmpty(scope)) return [];
      let rows = applyIds(data.zones, filters);
      if (filters?.bbox && postgisInstalled) {
        rows = rows.filter((z) => {
          const val = z.boundaryGeojson ? validateGeoJsonGeometry(z.boundaryGeojson, ['Polygon']) : null;
          return (
            (val?.bbox && bboxesIntersect(val.bbox, filters.bbox!)) ||
            pointInBbox(z.centerLng, z.centerLat, filters.bbox!)
          );
        });
      }
      return applyLimit(rows, filters);
    },
    async loadPipelines(scope, filters) {
      spies.loadPipelines(scope, filters);
      if (isEmpty(scope)) return [];
      return applyLimit(applyIds(data.pipelines, filters), filters);
    },
    async loadAssets(scope, filters) {
      spies.loadAssets(scope, filters);
      if (isEmpty(scope)) return [];
      let rows = applyIds(data.assets, filters);
      if (filters?.bbox) {
        rows = rows.filter((a) => pointInBbox(a.lng, a.lat, filters.bbox!));
      }
      return applyLimit(rows, filters);
    },
    async loadMeters(scope, filters) {
      spies.loadMeters(scope, filters);
      if (isEmpty(scope)) return [];
      let rows = applyIds(data.meters, filters);
      if (filters?.bbox) {
        rows = rows.filter((m) => pointInBbox(m.lng, m.lat, filters.bbox!));
      }
      return applyLimit(rows, filters);
    },
  };

  return { store, spies, data };
}

function makeStubServices() {
  const getCases = vi.fn(async () => ({
    items: [
      {
        id: 'anom-pipe',
        zoneId: ZONE_1,
        zoneCode: 'DMA-CHE-01',
        zoneNameEn: 'Royapuram North',
        zoneNameTa: 'ராயபுரம் வடக்கு',
        districtId: DIST_1,
        districtCode: 'TN-CHE',
        pipelineSegmentId: PIPE_1,
        pipelineSegmentCode: 'PIPE-CHE-01',
        meterId: METER_1,
        meterCode: 'MTR-CHE-01',
        anomalyType: 'NIGHT_FLOW_SPIKE',
        severity: 'HIGH',
        status: 'CONFIRMED_LEAK',
        isConfirmedLeak: true,
        priorityScore: 81.2,
        priorityBand: 'CRITICAL',
        confidenceScore: 84,
        confidenceBand: 'HIGH',
        estimatedExcessKl: 140,
        estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
        topCauseCategory: 'PHYSICAL_LEAKAGE',
        topCauseWeightPct: 78,
        hasUnresolvedConflict: false,
        unresolvedConflictCount: 0,
        activeInspectionCode: 'INSP-01',
        activeInspectionStatus: 'OPEN',
        detectedAt: '2026-10-10T02:00:00Z',
        dataOrigin: 'SYNTHETIC_DEMO',
      },
      {
        id: 'anom-unmapped',
        zoneId: 'missing-zone-id',
        zoneCode: 'DMA-UNK',
        zoneNameEn: 'Unknown',
        zoneNameTa: 'தெரியாதது',
        districtId: DIST_1,
        districtCode: 'TN-CHE',
        pipelineSegmentId: null,
        pipelineSegmentCode: null,
        meterId: null,
        meterCode: null,
        anomalyType: 'PRESSURE_DROP',
        severity: 'MEDIUM',
        status: 'UNDER_REVIEW',
        isConfirmedLeak: false,
        priorityScore: 52,
        priorityBand: 'MEDIUM',
        confidenceScore: 60,
        confidenceBand: 'MEDIUM',
        estimatedExcessKl: 30,
        estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
        topCauseCategory: 'UNCLASSIFIED',
        topCauseWeightPct: 100,
        hasUnresolvedConflict: false,
        unresolvedConflictCount: 0,
        activeInspectionCode: null,
        activeInspectionStatus: null,
        detectedAt: '2026-10-11T04:00:00Z',
        dataOrigin: 'SYNTHETIC_DEMO',
      },
    ],
    pagination: {
      total: 2,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    },
  }));

  const getDistribution = vi.fn(async () => ({
    periodStart: '2026-09-01',
    periodEnd: '2026-10-01',
    zones: [
      {
        zoneId: ZONE_1,
        zoneCode: 'DMA-CHE-01',
        sivKl: 180000,
        sivMld: 6.0,
        targetSupplyMld: 6.5,
        targetAttainmentPct: 92.3,
        dataOrigin: 'SYNTHETIC_DEMO',
      },
    ],
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Illustrative demo data only.',
    },
  }));

  const getNrw = vi.fn(async () => ({
    periodStart: '2026-09-01',
    periodEnd: '2026-10-01',
    zones: [
      {
        zoneId: ZONE_1,
        zoneCode: 'DMA-CHE-01',
        nrwPct: 28.4,
        ufwPct: 26.1,
        estimatedResidualRealLossKl: 18500,
        hasNegativeResidual: false,
        completenessPct: 88,
        confidenceBand: 'HIGH',
        balanceStatus: 'RESIDUAL_EXCEEDS_UNCERTAINTY',
        dataOrigin: 'SYNTHETIC_DEMO',
      },
    ],
    provenance: {
      dataOrigin: 'SYNTHETIC_DEMO',
      measurementBasis: 'SYNTHETIC_MODEL',
      calculationBasis: 'DERIVED_BALANCE',
      qualityStatus: 'SIMULATED_DEMO',
      originsPresent: ['SYNTHETIC_DEMO'],
      hasSyntheticData: true,
      syntheticWarning: 'Illustrative demo data only.',
    },
  }));

  return {
    waterService: { getDistribution, getNrw } as unknown as WaterIntelligenceService,
    leakageService: { getCases } as unknown as LeakageIntelligenceService,
    spies: { getCases, getDistribution, getNrw },
  };
}

describe('GeographicIntelligenceService', () => {
  it('uses DB-side aggregations for overview without loading full infrastructure rows', async () => {
    const { store, spies } = makeStore(false);
    const { waterService, leakageService } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);
    const ov = await service.getOverview(SCOPED_SCOPE, {});

    expect(ov.spatialEngine.mode).toBe('FALLBACK_GEOJSON');
    expect(ov.hasSchematicBoundaries).toBe(true);
    expect(ov.provenance.hasSyntheticData).toBe(true);
    expect(ov.counts.districts).toBe(1);
    expect(ov.counts.zones).toBe(2);
    expect(ov.counts.pipelines).toBe(1);
    expect(ov.counts.assets).toBe(1);
    expect(ov.counts.meters).toBe(1);

    // Issue 1 regression: overview MUST aggregate in DB, never load raw layer rows
    expect(spies.aggregateOverview).toHaveBeenCalledWith(SCOPED_SCOPE, expect.any(Object));
    expect(spies.aggregateDataQuality).toHaveBeenCalledWith(SCOPED_SCOPE, expect.any(Object));
    expect(spies.loadDistricts).not.toHaveBeenCalled();
    expect(spies.loadZones).not.toHaveBeenCalled();
    expect(spies.loadPipelines).not.toHaveBeenCalled();
    expect(spies.loadAssets).not.toHaveBeenCalled();
    expect(spies.loadMeters).not.toHaveBeenCalled();
  });

  it('uses countZonesByDistrict and keeps districts without boundaries as CENTER_POINT_FALLBACK', async () => {
    const { store, spies } = makeStore(false);
    const { waterService, leakageService } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);

    const districts = await service.getDistricts(STATEWIDE_SCOPE, { limit: 10 });
    expect(districts.items[0].boundaryGeojson).toBeNull();
    expect(districts.items[0].geometrySource).toBe('CENTER_POINT_FALLBACK');
    expect(districts.items[0].zoneCount).toBe(2);
    expect(spies.countZonesByDistrict).toHaveBeenCalledTimes(1);
    expect(spies.loadZones).not.toHaveBeenCalled();
    expect(spies.loadDistricts).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: 11 }),
    );

    const zones = await service.getZones(STATEWIDE_SCOPE, { limit: 50 });
    expect(zones.items.find((z) => z.id === ZONE_1)?.geometryStatus).toBe('VALID');
    const badZone = zones.items.find((z) => z.id === ZONE_2);
    expect(badZone?.geometryStatus).toBe('INVALID');
    expect(badZone?.boundaryGeojson).toBeNull();
    expect(spies.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: 51 }),
    );
  });

  it('delegates hotspots to LeakageIntelligenceService and loads only referenced spatial IDs', async () => {
    const { store, spies: storeSpies } = makeStore(true);
    const { waterService, leakageService, spies } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);

    const hotspots = await service.getLeakageHotspots(STATEWIDE_SCOPE, {});
    expect(spies.getCases).toHaveBeenCalledTimes(1);
    expect(hotspots.spatialEngine.mode).toBe('POSTGIS');
    expect(hotspots.items.length).toBe(1);
    expect(hotspots.items[0].locationPrecision).toBe('PIPELINE_SEGMENT');
    expect(hotspots.items[0].isConfirmedLeak).toBe(true);
    expect(hotspots.unmappedHotspots.length).toBe(1);
    expect(hotspots.unmappedHotspots[0].entityId).toBe('anom-unmapped');

    // Issue 1 regression: hotspots must only fetch referenced IDs, not full tables
    expect(storeSpies.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ ids: [ZONE_1, 'missing-zone-id'], limit: 2 }),
    );
    expect(storeSpies.loadPipelines).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ ids: [PIPE_1], limit: 1 }),
    );
    expect(storeSpies.loadMeters).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ ids: [METER_1], limit: 1 }),
    );
  });

  it('skips geometry lookups in getLeakageHotspots when zero cases exist', async () => {
    const { store, spies } = makeStore(true);
    const emptyLeakage = {
      getCases: vi.fn(async () => ({
        items: [],
        pagination: { total: 0, page: 1, pageSize: 100, totalPages: 0 },
      })),
    } as unknown as LeakageIntelligenceService;
    const service = new GeographicIntelligenceService(store, undefined, emptyLeakage);
    const res = await service.getLeakageHotspots(SCOPED_SCOPE, {});
    expect(res.items).toEqual([]);
    expect(spies.loadZones).not.toHaveBeenCalled();
    expect(spies.loadPipelines).not.toHaveBeenCalled();
    expect(spies.loadMeters).not.toHaveBeenCalled();
  });

  it('delegates water overlays to WaterIntelligenceService with bounded zone retrieval', async () => {
    const { store, spies: storeSpies } = makeStore(false);
    const { waterService, leakageService, spies } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);

    const overlays = await service.getWaterOverlays(STATEWIDE_SCOPE, { metric: 'NRW_PCT' });
    expect(spies.getDistribution).toHaveBeenCalledTimes(1);
    expect(spies.getNrw).toHaveBeenCalledTimes(1);
    expect(storeSpies.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: GIS_QUERY_LIMITS.zonesMax + 1 }),
    );
    const z1 = overlays.items.find((i) => i.zoneId === ZONE_1);
    expect(z1?.nrwPct).toBe(28.4);
    expect(z1?.sivMld).toBe(6.0);
    expect(z1?.isSchematicBoundary).toBe(true);
    expect(overlays.truncated).toBe(false);
  });

  it('returns consistent bbox results between PostGIS and fallback modes and bounds fallback scans', async () => {
    const bboxStr = '80.26,13.08,80.32,13.14';
    const pg = makeStore(true);
    const fb = makeStore(false);
    const { waterService, leakageService } = makeStubServices();

    const pgService = new GeographicIntelligenceService(pg.store, waterService, leakageService);
    const fbService = new GeographicIntelligenceService(fb.store, waterService, leakageService);

    const [pgZones, fbZones] = await Promise.all([
      pgService.getZones(STATEWIDE_SCOPE, { bbox: bboxStr, limit: 50 }),
      fbService.getZones(STATEWIDE_SCOPE, { bbox: bboxStr, limit: 50 }),
    ]);

    expect(pgZones.items.map((z) => z.id)).toEqual([ZONE_1]);
    expect(fbZones.items.map((z) => z.id)).toEqual([ZONE_1]);
    expect(fb.spies.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: GIS_QUERY_LIMITS.fallbackScanZonesMax }),
    );
    expect(pg.spies.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: 51 }),
    );
  });

  it('enforces bounded limits and flags truncation on fallback infrastructure scans', async () => {
    const { store } = makeStore(false);
    const manyPipes: StoredPipelineGeoRow[] = Array.from(
      { length: GIS_QUERY_LIMITS.fallbackScanPipelinesMax },
      (_, idx) => ({
        id: `p-${idx}`,
        segmentCode: `P-${idx}`,
        zoneId: ZONE_1,
        zoneCode: 'DMA-CHE-01',
        districtId: DIST_1,
        nameEn: `Pipe ${idx}`,
        nameTa: `குழாய் ${idx}`,
        material: 'DI',
        diameterMm: 200,
        lengthM: 100,
        installedYear: 2015,
        nominalPressureBar: 3,
        conditionScore: 70,
        geometryGeojson: {
          type: 'LineString',
          coordinates: [
            [80.28, 13.10],
            [80.29, 13.11],
          ],
        },
        isActive: true,
        hasPostgisGeom: false,
        dataOrigin: 'SYNTHETIC_DEMO',
      }),
    );
    store.loadPipelines = vi.fn(async () => manyPipes);

    const service = new GeographicIntelligenceService(store);
    const res = await service.getInfrastructure(STATEWIDE_SCOPE, {
      layers: 'pipelines',
      bbox: '80.2,13.0,80.4,13.2',
      limit: 100,
    });
    expect(res.pipelines.length).toBe(100);
    expect(res.truncated.pipelines).toBe(true);
  });

  it('returns empty arrays cleanly for users with empty access scope', async () => {
    const { store } = makeStore(false);
    const { waterService, leakageService } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);

    const ov = await service.getOverview(EMPTY_SCOPE, {});
    expect(ov.counts.districts).toBe(0);
    expect(ov.counts.zones).toBe(0);

    const zones = await service.getZones(EMPTY_SCOPE, {});
    expect(zones.items).toEqual([]);
    const infra = await service.getInfrastructure(EMPTY_SCOPE, {});
    expect(infra.pipelines).toEqual([]);
    expect(infra.assets).toEqual([]);
    expect(infra.meters).toEqual([]);
  });

  it('combines exact DB-side data quality summary with bounded RFC 7946 inspection', async () => {
    const { store, spies } = makeStore(false);
    const { waterService, leakageService } = makeStubServices();
    const service = new GeographicIntelligenceService(store, waterService, leakageService);

    const dq = await service.getDataQuality(STATEWIDE_SCOPE, {});
    expect(spies.aggregateDataQuality).toHaveBeenCalledTimes(1);
    expect(spies.loadPipelines).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ limit: GIS_QUERY_LIMITS.dataQualityInspectPerTable }),
    );
    expect(dq.summary.missingDistrictBoundaries).toBe(1);
    expect(dq.summary.invalidCount).toBeGreaterThanOrEqual(1);
    expect(dq.summary.unmappedAnomaliesCount).toBe(1);
    expect(dq.truncated).toBe(false);
    expect(dq.issues.some((i) => i.code === 'MISSING_DISTRICT_BOUNDARY')).toBe(true);
    expect(dq.issues.some((i) => i.code === 'UNCLOSED_RING')).toBe(true);
  });

  it('repository emits parameterized PostGIS ST_Intersects, SRID 4326, ORDER BY, and LIMIT SQL', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const dialect = new PgDialect();
    const capturedQueries: { sql: string; params: unknown[] }[] = [];

    const makeFakeDb = (postgisInstalled: boolean): NeerguardDatabase => {
      const chain = {
        from() {
          return chain;
        },
        innerJoin() {
          return chain;
        },
        where(cond: unknown) {
          (chain as { _where?: unknown })._where = cond;
          return chain;
        },
        orderBy(...cols: unknown[]) {
          (chain as { _order?: unknown })._order = cols;
          return chain;
        },
        limit(lim: number) {
          (chain as { _limit?: number })._limit = lim;
          const built = dialect.sqlToQuery(
            // Capture compiled WHERE predicate + LIMIT directly via Drizzle dialect
            ((chain as { _where?: { getSQL?: () => unknown } })._where ?? { queryChunks: [] }) as never,
          );
          capturedQueries.push({ sql: `${built.sql} LIMIT ${lim}`, params: built.params });
          return Promise.resolve([]);
        },
        groupBy() {
          return Promise.resolve([]);
        },
        _where: undefined as unknown,
        _order: undefined as unknown,
        _limit: undefined as number | undefined,
      };
      return {
        async execute(q: { queryChunks?: unknown[] }) {
          const text = dialect.sqlToQuery(q as never).sql;
          if (text.includes('pg_extension')) {
            return { rows: postgisInstalled ? [{ extversion: '3.4.2' }] : [] };
          }
          if (text.includes('information_schema.columns')) {
            return {
              rows: postgisInstalled
                ? [
                    { table_name: 'districts' },
                    { table_name: 'distribution_zones' },
                    { table_name: 'pipeline_segments' },
                    { table_name: 'infrastructure_assets' },
                    { table_name: 'flow_meters' },
                  ]
                : [],
            };
          }
          return { rows: [] };
        },
        select() {
          return chain;
        },
      } as unknown as NeerguardDatabase;
    };

    const pgStore = createDatabaseGeographicStore(() => makeFakeDb(true));
    await pgStore.loadPipelines(SCOPED_SCOPE, {
      bbox: { minLng: 80.2, minLat: 13.0, maxLng: 80.4, maxLat: 13.2 },
      limit: 50,
    });

    expect(capturedQueries.length).toBe(1);
    const pipeSql = capturedQueries[0].sql;
    expect(pipeSql).toContain('ST_Intersects');
    expect(pipeSql).toContain('ST_MakeEnvelope');
    expect(pipeSql).toContain('4326');
    expect(pipeSql).not.toContain('OR "pipeline_segments".geom IS NULL');
    expect(pipeSql).toContain('LIMIT 50');
    // Scope predicate AND bbox predicate must both be present & parameterized
    expect(pipeSql).toContain('"distribution_zones"."district_id"');
    expect(capturedQueries[0].params).toContain(DIST_1);
    expect(capturedQueries[0].params).toContain(ZONE_1);
    expect(capturedQueries[0].params).toContain(80.2);

    // Fallback mode: point assets must still filter by SQL lng/lat BETWEEN and LIMIT
    capturedQueries.length = 0;
    const fbStore = createDatabaseGeographicStore(() => makeFakeDb(false));
    await fbStore.loadAssets(SCOPED_SCOPE, {
      bbox: { minLng: 80.2, minLat: 13.0, maxLng: 80.4, maxLat: 13.2 },
      limit: 25,
    });
    expect(capturedQueries.length).toBe(1);
    expect(capturedQueries[0].sql).toContain('BETWEEN');
    expect(capturedQueries[0].sql).toContain('LIMIT 25');
    expect(capturedQueries[0].sql).not.toContain('ST_Intersects');
    expect(capturedQueries[0].params).toContain(DIST_1);
  });

  it('paginates leakage hotspots past 100 cases, deduplicates IDs, and keeps summary counts consistent (Issue 2)', async () => {
    const { store } = makeStore(true);
    const makeCase = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      zoneId: ZONE_1,
      zoneCode: 'DMA-CHE-01',
      zoneNameEn: 'Royapuram North',
      zoneNameTa: 'ராயபுரம் வடக்கு',
      districtId: DIST_1,
      districtCode: 'TN-CHE',
      pipelineSegmentId: PIPE_1,
      pipelineSegmentCode: 'PIPE-CHE-01',
      meterId: METER_1,
      meterCode: 'MTR-CHE-01',
      anomalyType: 'NIGHT_FLOW_SPIKE',
      severity: 'HIGH',
      status: 'CONFIRMED_LEAK',
      isConfirmedLeak: true,
      priorityScore: 75,
      priorityBand: 'HIGH',
      confidenceScore: 80,
      confidenceBand: 'HIGH',
      estimatedExcessKl: 50,
      estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
      topCauseCategory: 'PHYSICAL_LEAKAGE',
      topCauseWeightPct: 70,
      hasUnresolvedConflict: false,
      unresolvedConflictCount: 0,
      activeInspectionCode: null,
      activeInspectionStatus: null,
      detectedAt: '2026-10-10T02:00:00Z',
      dataOrigin: 'SYNTHETIC_DEMO',
      ...overrides,
    });

    const page1 = Array.from({ length: 100 }, (_, i) => makeCase(`c-${i}`));
    const page2 = [
      ...Array.from({ length: 99 }, (_, i) => makeCase(`c-${100 + i}`)),
      makeCase('c-0'), // duplicate from page 1
    ];
    const page3 = [
      ...Array.from({ length: 49 }, (_, i) => makeCase(`c-${199 + i}`)),
      makeCase('c-unmapped', {
        zoneId: 'unknown-zone',
        pipelineSegmentId: null,
        meterId: null,
      }),
    ];

    const getCases = vi.fn(async (_scope: AccessScope, q?: { page?: number }) => {
      const page = q?.page ?? 1;
      const items = page === 1 ? page1 : page === 2 ? page2 : page3;
      return {
        items,
        pagination: { total: 250, page, pageSize: 100, totalPages: 3 },
      };
    });

    const leakageService = { getCases } as unknown as LeakageIntelligenceService;
    const service = new GeographicIntelligenceService(store, undefined, leakageService);
    const res = await service.getLeakageHotspots(STATEWIDE_SCOPE, {});

    expect(getCases).toHaveBeenCalledTimes(3);
    expect(res.duplicateCount).toBe(1);
    expect(res.totalMatching).toBe(250);
    expect(res.mappedCount).toBe(248);
    expect(res.unmappedCount).toBe(1);
    expect(res.mappedCount! + res.unmappedCount! + res.duplicateCount!).toBe(res.totalMatching);
    expect(res.items.length).toBe(248);
    expect(res.unmappedHotspots.length).toBe(1);
    expect(res.truncated).toBe(false);
  });

  it('flags hotspot truncation when total cases exceed GIS_QUERY_LIMITS.hotspotsMax and filters out-of-scope cases (Issue 2)', async () => {
    const { store } = makeStore(true);
    const makePageItems = (page: number) =>
      Array.from({ length: 100 }, (_, i) => ({
        id: `cap-${page}-${i}`,
        zoneId: i === 0 && page === 1 ? 'outside-zone' : ZONE_1,
        zoneCode: 'DMA-CHE-01',
        zoneNameEn: 'Zone',
        zoneNameTa: 'மண்டலம்',
        districtId: i === 0 && page === 1 ? 'outside-district' : DIST_1,
        districtCode: 'TN-CHE',
        pipelineSegmentId: null,
        pipelineSegmentCode: null,
        meterId: null,
        meterCode: null,
        anomalyType: 'PRESSURE_DROP',
        severity: 'MEDIUM',
        status: 'UNDER_REVIEW',
        isConfirmedLeak: false,
        priorityScore: 50,
        priorityBand: 'MEDIUM',
        confidenceScore: 60,
        confidenceBand: 'MEDIUM',
        estimatedExcessKl: 10,
        estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
        topCauseCategory: 'UNCLASSIFIED',
        topCauseWeightPct: 100,
        hasUnresolvedConflict: false,
        unresolvedConflictCount: 0,
        activeInspectionCode: null,
        activeInspectionStatus: null,
        detectedAt: '2026-10-10T02:00:00Z',
        dataOrigin: 'SYNTHETIC_DEMO',
      }));

    const getCases = vi.fn(async (_scope: AccessScope, q?: { page?: number }) => {
      const page = q?.page ?? 1;
      return {
        items: makePageItems(page),
        pagination: { total: 650, page, pageSize: 100, totalPages: 7 },
      };
    });

    const leakageService = { getCases } as unknown as LeakageIntelligenceService;
    const service = new GeographicIntelligenceService(store, undefined, leakageService);
    const res = await service.getLeakageHotspots(SCOPED_SCOPE, {});

    // 5 pages fetched (500 cap), ZONE_2 row dropped by canAccessZone
    expect(getCases).toHaveBeenCalledTimes(GIS_QUERY_LIMITS.hotspotsMax / GIS_QUERY_LIMITS.hotspotPageSize);
    expect(res.truncated).toBe(true);
    expect(res.items.length).toBe(499);
    expect(res.items.every((item) => item.zoneId === ZONE_1)).toBe(true);
  });

  it('fetches missing referenced zone/pipeline/meter IDs in getDataQuality outside the initial slice (Issue 2)', async () => {
    const { store, spies, data } = makeStore(false);
    const extraZoneId = 'zzzzzzzz-zzzz-4zzz-8zzz-zzzzzzzzzzzz';
    data.zones.push({
      ...data.zones[0],
      id: extraZoneId,
      code: 'DMA-EXTRA',
    });

    const baseLoadZones = store.loadZones.bind(store);
    store.loadZones = vi.fn(async (scope, filters) => {
      // Simulate initial slice missing extraZoneId, while explicit ids lookup returns it
      if (filters?.ids) return baseLoadZones(scope, filters);
      spies.loadZones(scope, filters);
      return [data.zones[0]];
    });

    const leakageService = {
      getCases: vi.fn(async () => ({
        items: [
          {
            id: 'anom-extra-zone',
            zoneId: extraZoneId,
            zoneCode: 'DMA-EXTRA',
            zoneNameEn: 'Extra Zone',
            zoneNameTa: 'கூடுதல் மண்டலம்',
            districtId: DIST_1,
            districtCode: 'TN-CHE',
            pipelineSegmentId: null,
            pipelineSegmentCode: null,
            meterId: null,
            meterCode: null,
            anomalyType: 'NIGHT_FLOW_SPIKE',
            severity: 'HIGH',
            status: 'UNDER_REVIEW',
            isConfirmedLeak: false,
            priorityScore: 70,
            priorityBand: 'HIGH',
            confidenceScore: 70,
            confidenceBand: 'HIGH',
            estimatedExcessKl: 20,
            estimatedExcessCalculationBasis: 'MODEL_ESTIMATE',
            topCauseCategory: 'PHYSICAL_LEAKAGE',
            topCauseWeightPct: 60,
            hasUnresolvedConflict: false,
            unresolvedConflictCount: 0,
            activeInspectionCode: null,
            activeInspectionStatus: null,
            detectedAt: '2026-10-12T00:00:00Z',
            dataOrigin: 'SYNTHETIC_DEMO',
          },
        ],
        pagination: { total: 1, page: 1, pageSize: 100, totalPages: 1 },
      })),
    } as unknown as LeakageIntelligenceService;

    const service = new GeographicIntelligenceService(store, undefined, leakageService);
    const dq = await service.getDataQuality(STATEWIDE_SCOPE, {});

    expect(store.loadZones).toHaveBeenCalledWith(
      STATEWIDE_SCOPE,
      expect.objectContaining({ ids: [extraZoneId], limit: 1 }),
    );
    expect(dq.summary.unmappedAnomaliesCount).toBe(0);
  });
});

import { z } from 'zod';
import {
  ANOMALY_STATUSES,
  DATA_ORIGINS,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type AnomalyType,
  type CalculationBasis,
  type DataOrigin,
  type InspectionStatus,
  type LossCauseCategory,
  type SeverityLevel,
} from './enums.ts';
import type {
  BalanceSnapshotStatus,
  MeterOperationalStatus,
  PipeMaterialCode,
  PriorityConfidenceBand,
} from './leakage-prioritisation.ts';
import type { ProvenanceViewDto } from './water-intelligence.ts';

// -----------------------------------------------------------------------------
// Constants & Bounding Boxes (WGS84 / SRID 4326, RFC 7946 [lng, lat] order)
// -----------------------------------------------------------------------------

export const GIS_MODULE_VERSION = 'GI-1.0.0' as const;

export const TN_BOUNDS = {
  minLng: 76.0,
  minLat: 7.5,
  maxLng: 81.0,
  maxLat: 14.0,
} as const;

export const MAX_BBOX_SPAN_DEG = 12;

export const GIS_ASSET_TYPES = [
  'OVERHEAD_TANK',
  'UNDERGROUND_SUMP',
  'PUMPING_STATION',
  'CONTROL_VALVE',
  'AIR_VALVE',
  'TREATMENT_PLANT',
  'BOOSTER_STATION',
] as const;
export type GisAssetType = (typeof GIS_ASSET_TYPES)[number];

export const GIS_PIPE_MATERIALS = ['DI', 'CI', 'HDPE', 'PVC', 'AC', 'MS', 'PSC'] as const;
export type GisPipeMaterial = (typeof GIS_PIPE_MATERIALS)[number];

export const GIS_METER_TYPES = [
  'BULK_INLET',
  'BULK_OUTLET',
  'DMA_INLET',
  'DMA_OUTLET',
  'CONSUMER_MASTER',
  'PRESSURE_SENSOR',
] as const;
export type GisMeterType = (typeof GIS_METER_TYPES)[number];

export const GIS_METER_STATUSES = [
  'ACTIVE',
  'CALIBRATION_DUE',
  'FAULTY',
  'DECOMMISSIONED',
] as const;

export const GIS_INFRASTRUCTURE_LAYERS = ['pipelines', 'assets', 'meters'] as const;
export type GisInfrastructureLayer = (typeof GIS_INFRASTRUCTURE_LAYERS)[number];

export const GIS_WATER_OVERLAY_METRICS = [
  'NRW_PCT',
  'RESIDUAL_REAL_LOSS_KL',
  'SIV_MLD',
  'TARGET_ATTAINMENT_PCT',
  'COMPLETENESS_PCT',
] as const;
export type GisWaterOverlayMetric = (typeof GIS_WATER_OVERLAY_METRICS)[number];

export const GIS_LOCATION_PRECISIONS = [
  'PIPELINE_SEGMENT',
  'FLOW_METER',
  'ZONE_CENTROID',
] as const;
export type GisLocationPrecision = (typeof GIS_LOCATION_PRECISIONS)[number];

export const GIS_QUALITY_ISSUE_CODES = [
  'MISSING_DISTRICT_BOUNDARY',
  'MISSING_ZONE_BOUNDARY',
  'MISSING_PIPELINE_GEOMETRY',
  'INVALID_GEOJSON',
  'WRONG_GEOMETRY_TYPE',
  'UNCLOSED_RING',
  'INSUFFICIENT_COORDINATES',
  'UNSUPPORTED_CRS',
  'OUT_OF_WGS84_RANGE',
  'OUT_OF_TN_BOUNDS',
  'POSTGIS_GEOM_NULL',
  'UNMAPPED_HOTSPOT',
  'ZONE_CENTROID_FALLBACK',
] as const;
export type GisQualityIssueCode = (typeof GIS_QUALITY_ISSUE_CODES)[number];

// -----------------------------------------------------------------------------
// Bounding Box & RFC 7946 GeoJSON Validation (Pure TS, Browser-Safe)
// -----------------------------------------------------------------------------

export interface BoundingBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export type GeoJsonPosition = [number, number];

export interface GeoJsonPoint {
  type: 'Point';
  coordinates: GeoJsonPosition;
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: GeoJsonPosition[];
}

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: GeoJsonPosition[][];
}

export interface GeoJsonMultiPolygon {
  type: 'MultiPolygon';
  coordinates: GeoJsonPosition[][][];
}

export type GeoJsonGeometry =
  | GeoJsonPoint
  | GeoJsonLineString
  | GeoJsonPolygon
  | GeoJsonMultiPolygon;

export interface GeoJsonValidationResult<T extends GeoJsonGeometry = GeoJsonGeometry> {
  valid: boolean;
  geometry: T | null;
  bbox: BoundingBox | null;
  issues: {
    severity: 'ERROR' | 'WARNING';
    code: GisQualityIssueCode;
    detail: string;
  }[];
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isInWgs84Range(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

export function isInTamilNaduBounds(lng: number, lat: number): boolean {
  return (
    lng >= TN_BOUNDS.minLng &&
    lng <= TN_BOUNDS.maxLng &&
    lat >= TN_BOUNDS.minLat &&
    lat <= TN_BOUNDS.maxLat
  );
}

export function parseBoundingBox(raw: string): BoundingBox | null {
  const parts = raw.split(',').map((s) => s.trim());
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [minLng, minLat, maxLng, maxLat] = nums;
  if (!isInWgs84Range(minLng, minLat) || !isInWgs84Range(maxLng, maxLat)) return null;
  if (minLng >= maxLng || minLat >= maxLat) return null;
  if (maxLng - minLng > MAX_BBOX_SPAN_DEG || maxLat - minLat > MAX_BBOX_SPAN_DEG) return null;
  return { minLng, minLat, maxLng, maxLat };
}

export function bboxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return a.minLng <= b.maxLng && a.maxLng >= b.minLng && a.minLat <= b.maxLat && a.maxLat >= b.minLat;
}

export function pointInBbox(lng: number, lat: number, bbox: BoundingBox): boolean {
  return lng >= bbox.minLng && lng <= bbox.maxLng && lat >= bbox.minLat && lat <= bbox.maxLat;
}

function expandBbox(acc: BoundingBox | null, lng: number, lat: number): BoundingBox {
  if (!acc) return { minLng: lng, minLat: lat, maxLng: lng, maxLat: lat };
  return {
    minLng: Math.min(acc.minLng, lng),
    minLat: Math.min(acc.minLat, lat),
    maxLng: Math.max(acc.maxLng, lng),
    maxLat: Math.max(acc.maxLat, lat),
  };
}

function validatePosition(
  pos: unknown,
  issues: GeoJsonValidationResult['issues'],
  bboxRef: { value: BoundingBox | null; warnedOutOfTn: boolean },
): GeoJsonPosition | null {
  if (!Array.isArray(pos) || pos.length < 2 || !isFiniteNumber(pos[0]) || !isFiniteNumber(pos[1])) {
    issues.push({
      severity: 'ERROR',
      code: 'INVALID_GEOJSON',
      detail: 'Position must be a finite [lng, lat] numeric tuple.',
    });
    return null;
  }
  const lng = pos[0];
  const lat = pos[1];
  if (!isInWgs84Range(lng, lat)) {
    issues.push({
      severity: 'ERROR',
      code: 'OUT_OF_WGS84_RANGE',
      detail: `Coordinate [${lng}, ${lat}] exceeds WGS84 bounds.`,
    });
    return null;
  }
  if (!bboxRef.warnedOutOfTn && !isInTamilNaduBounds(lng, lat)) {
    bboxRef.warnedOutOfTn = true;
    issues.push({
      severity: 'WARNING',
      code: 'OUT_OF_TN_BOUNDS',
      detail: `Coordinate [${lng}, ${lat}] lies outside the Tamil Nadu operational bounding box.`,
    });
  }
  bboxRef.value = expandBbox(bboxRef.value, lng, lat);
  return [lng, lat];
}

function validateRing(
  ring: unknown,
  issues: GeoJsonValidationResult['issues'],
  bboxRef: { value: BoundingBox | null; warnedOutOfTn: boolean },
): GeoJsonPosition[] | null {
  if (!Array.isArray(ring) || ring.length < 4) {
    issues.push({
      severity: 'ERROR',
      code: 'INSUFFICIENT_COORDINATES',
      detail: 'Polygon linear ring must contain at least 4 positions.',
    });
    return null;
  }
  const coords: GeoJsonPosition[] = [];
  for (const pos of ring) {
    const validPos = validatePosition(pos, issues, bboxRef);
    if (!validPos) return null;
    coords.push(validPos);
  }
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    issues.push({
      severity: 'ERROR',
      code: 'UNCLOSED_RING',
      detail: 'Polygon linear ring must close (first and last positions must match).',
    });
    return null;
  }
  return coords;
}

export function validateGeoJsonGeometry<T extends GeoJsonGeometry['type']>(
  raw: unknown,
  allowedTypes: readonly T[],
): GeoJsonValidationResult<Extract<GeoJsonGeometry, { type: T }>> {
  const issues: GeoJsonValidationResult['issues'] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    issues.push({
      severity: 'ERROR',
      code: 'INVALID_GEOJSON',
      detail: 'GeoJSON value must be an object.',
    });
    return { valid: false, geometry: null, bbox: null, issues };
  }

  const record = raw as Record<string, unknown>;
  if ('crs' in record && record.crs !== undefined && record.crs !== null) {
    issues.push({
      severity: 'ERROR',
      code: 'UNSUPPORTED_CRS',
      detail: 'Non-RFC-7946 legacy crs property is rejected; geometries must use WGS84 (SRID 4326).',
    });
    return { valid: false, geometry: null, bbox: null, issues };
  }

  const geomType = record.type;
  if (typeof geomType !== 'string' || !allowedTypes.includes(geomType as T)) {
    issues.push({
      severity: 'ERROR',
      code: 'WRONG_GEOMETRY_TYPE',
      detail: `Expected geometry type in [${allowedTypes.join(', ')}], received ${String(geomType)}.`,
    });
    return { valid: false, geometry: null, bbox: null, issues };
  }

  const bboxRef = { value: null as BoundingBox | null, warnedOutOfTn: false };
  const coordsRaw = record.coordinates;

  if (geomType === 'Point') {
    const pos = validatePosition(coordsRaw, issues, bboxRef);
    if (!pos) return { valid: false, geometry: null, bbox: null, issues };
    return {
      valid: true,
      geometry: { type: 'Point', coordinates: pos } as Extract<GeoJsonGeometry, { type: T }>,
      bbox: bboxRef.value,
      issues,
    };
  }

  if (geomType === 'LineString') {
    if (!Array.isArray(coordsRaw) || coordsRaw.length < 2) {
      issues.push({
        severity: 'ERROR',
        code: 'INSUFFICIENT_COORDINATES',
        detail: 'LineString must contain at least 2 positions.',
      });
      return { valid: false, geometry: null, bbox: null, issues };
    }
    const coords: GeoJsonPosition[] = [];
    for (const pos of coordsRaw) {
      const validPos = validatePosition(pos, issues, bboxRef);
      if (!validPos) return { valid: false, geometry: null, bbox: null, issues };
      coords.push(validPos);
    }
    const unique = new Set(coords.map((c) => `${c[0]},${c[1]}`));
    if (unique.size < 2) {
      issues.push({
        severity: 'ERROR',
        code: 'INSUFFICIENT_COORDINATES',
        detail: 'LineString must contain at least 2 distinct positions.',
      });
      return { valid: false, geometry: null, bbox: null, issues };
    }
    return {
      valid: true,
      geometry: { type: 'LineString', coordinates: coords } as Extract<GeoJsonGeometry, { type: T }>,
      bbox: bboxRef.value,
      issues,
    };
  }

  if (geomType === 'Polygon') {
    if (!Array.isArray(coordsRaw) || coordsRaw.length < 1) {
      issues.push({
        severity: 'ERROR',
        code: 'INSUFFICIENT_COORDINATES',
        detail: 'Polygon must contain at least 1 linear ring.',
      });
      return { valid: false, geometry: null, bbox: null, issues };
    }
    const rings: GeoJsonPosition[][] = [];
    for (const ring of coordsRaw) {
      const validRing = validateRing(ring, issues, bboxRef);
      if (!validRing) return { valid: false, geometry: null, bbox: null, issues };
      rings.push(validRing);
    }
    return {
      valid: true,
      geometry: { type: 'Polygon', coordinates: rings } as Extract<GeoJsonGeometry, { type: T }>,
      bbox: bboxRef.value,
      issues,
    };
  }

  // MultiPolygon
  if (!Array.isArray(coordsRaw) || coordsRaw.length < 1) {
    issues.push({
      severity: 'ERROR',
      code: 'INSUFFICIENT_COORDINATES',
      detail: 'MultiPolygon must contain at least 1 polygon.',
    });
    return { valid: false, geometry: null, bbox: null, issues };
  }
  const polygons: GeoJsonPosition[][][] = [];
  for (const poly of coordsRaw) {
    if (!Array.isArray(poly) || poly.length < 1) {
      issues.push({
        severity: 'ERROR',
        code: 'INSUFFICIENT_COORDINATES',
        detail: 'Each polygon in MultiPolygon must contain at least 1 linear ring.',
      });
      return { valid: false, geometry: null, bbox: null, issues };
    }
    const rings: GeoJsonPosition[][] = [];
    for (const ring of poly) {
      const validRing = validateRing(ring, issues, bboxRef);
      if (!validRing) return { valid: false, geometry: null, bbox: null, issues };
      rings.push(validRing);
    }
    polygons.push(rings);
  }
  return {
    valid: true,
    geometry: { type: 'MultiPolygon', coordinates: polygons } as Extract<GeoJsonGeometry, { type: T }>,
    bbox: bboxRef.value,
    issues,
  };
}

/**
 * Returns the deterministic midpoint along a LineString by cumulative segment length.
 */
export function lineStringMidpoint(geometry: GeoJsonLineString): GeoJsonPosition {
  const coords = geometry.coordinates;
  if (coords.length === 1) return [coords[0][0], coords[0][1]];

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const dx = coords[i + 1][0] - coords[i][0];
    const dy = coords[i + 1][1] - coords[i][1];
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    total += len;
  }
  if (total === 0) return [coords[0][0], coords[0][1]];

  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i += 1) {
    if (acc + segLengths[i] >= half && segLengths[i] > 0) {
      const t = (half - acc) / segLengths[i];
      return [
        coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t,
        coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t,
      ];
    }
    acc += segLengths[i];
  }
  const last = coords[coords.length - 1];
  return [last[0], last[1]];
}

export interface HotspotAnchorResolution {
  mapped: boolean;
  locationPrecision: GisLocationPrecision | null;
  anchorPoint: GeoJsonPosition | null;
  anchorGeometry: GeoJsonLineString | GeoJsonPoint | null;
  unmappedReason: string | null;
}

export function resolveHotspotAnchor(params: {
  pipelineGeometry: GeoJsonLineString | null;
  meterPoint: GeoJsonPosition | null;
  zoneCenter: GeoJsonPosition | null;
}): HotspotAnchorResolution {
  if (params.pipelineGeometry) {
    return {
      mapped: true,
      locationPrecision: 'PIPELINE_SEGMENT',
      anchorPoint: lineStringMidpoint(params.pipelineGeometry),
      anchorGeometry: params.pipelineGeometry,
      unmappedReason: null,
    };
  }
  if (params.meterPoint && isInWgs84Range(params.meterPoint[0], params.meterPoint[1])) {
    return {
      mapped: true,
      locationPrecision: 'FLOW_METER',
      anchorPoint: [params.meterPoint[0], params.meterPoint[1]],
      anchorGeometry: { type: 'Point', coordinates: [params.meterPoint[0], params.meterPoint[1]] },
      unmappedReason: null,
    };
  }
  if (params.zoneCenter && isInWgs84Range(params.zoneCenter[0], params.zoneCenter[1])) {
    return {
      mapped: true,
      locationPrecision: 'ZONE_CENTROID',
      anchorPoint: [params.zoneCenter[0], params.zoneCenter[1]],
      anchorGeometry: { type: 'Point', coordinates: [params.zoneCenter[0], params.zoneCenter[1]] },
      unmappedReason: null,
    };
  }
  return {
    mapped: false,
    locationPrecision: null,
    anchorPoint: null,
    anchorGeometry: null,
    unmappedReason: 'No valid pipeline geometry, meter coordinate, or zone centroid available.',
  };
}

// -----------------------------------------------------------------------------
// Strict Zod Query Parameter Schemas
// -----------------------------------------------------------------------------

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const bboxQuerySchema = z
  .string()
  .trim()
  .refine((v) => parseBoundingBox(v) !== null, {
    message: 'bbox must be minLng,minLat,maxLng,maxLat in WGS84 with span <= 12 degrees.',
  });

const boolQuerySchema = z.preprocess((v) => {
  if (v === 'true' || v === true) return true;
  if (v === 'false' || v === false) return false;
  return v;
}, z.boolean());

const baseGeoFilterShape = {
  bbox: bboxQuerySchema.optional(),
  districtId: z.string().uuid('Invalid district identifier').optional(),
  zoneId: z.string().uuid('Invalid zone identifier').optional(),
  dataOrigin: z.enum(DATA_ORIGINS).optional(),
};

export const geographicOverviewQuerySchema = z.strictObject({
  districtId: z.string().uuid('Invalid district identifier').optional(),
  zoneId: z.string().uuid('Invalid zone identifier').optional(),
  dataOrigin: z.enum(DATA_ORIGINS).optional(),
});
export type GeographicOverviewQuery = z.infer<typeof geographicOverviewQuerySchema>;

export const geographicDistrictsQuerySchema = z.strictObject({
  ...baseGeoFilterShape,
  includeBoundaries: boolQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
export type GeographicDistrictsQuery = z.infer<typeof geographicDistrictsQuerySchema>;

export const geographicZonesQuerySchema = z.strictObject({
  ...baseGeoFilterShape,
  includeInactive: boolQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
export type GeographicZonesQuery = z.infer<typeof geographicZonesQuerySchema>;

export const geographicInfrastructureQuerySchema = z.strictObject({
  ...baseGeoFilterShape,
  layers: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => {
        if (!v) return true;
        const parts = v.split(',').map((s) => s.trim()).filter(Boolean);
        return (
          parts.length > 0 &&
          parts.every((p) => (GIS_INFRASTRUCTURE_LAYERS as readonly string[]).includes(p))
        );
      },
      { message: 'layers must be a comma-separated subset of pipelines,assets,meters.' },
    ),
  pipeMaterial: z.enum(GIS_PIPE_MATERIALS).optional(),
  assetType: z.enum(GIS_ASSET_TYPES).optional(),
  meterStatus: z.enum(GIS_METER_STATUSES).optional(),
  includeInactive: boolQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});
export type GeographicInfrastructureQuery = z.infer<typeof geographicInfrastructureQuerySchema>;

export const geographicLeakageHotspotsQuerySchema = z.strictObject({
  ...baseGeoFilterShape,
  priorityBand: z.enum(SEVERITY_LEVELS).optional(),
  status: z.enum(ANOMALY_STATUSES).optional(),
  confirmedOnly: boolQuerySchema.optional(),
  hasConflictOnly: boolQuerySchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
export type GeographicLeakageHotspotsQuery = z.infer<typeof geographicLeakageHotspotsQuerySchema>;

export const geographicWaterOverlaysQuerySchema = z
  .strictObject({
    ...baseGeoFilterShape,
    startDate: z.string().regex(isoDateRegex, 'Expected YYYY-MM-DD').optional(),
    endDate: z.string().regex(isoDateRegex, 'Expected YYYY-MM-DD').optional(),
    metric: z.enum(GIS_WATER_OVERLAY_METRICS).optional(),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type GeographicWaterOverlaysQuery = z.infer<typeof geographicWaterOverlaysQuerySchema>;

export const geographicDataQualityQuerySchema = z.strictObject({
  districtId: z.string().uuid('Invalid district identifier').optional(),
  zoneId: z.string().uuid('Invalid zone identifier').optional(),
  dataOrigin: z.enum(DATA_ORIGINS).optional(),
});
export type GeographicDataQualityQuery = z.infer<typeof geographicDataQualityQuerySchema>;

// -----------------------------------------------------------------------------
// API Response DTOs
// -----------------------------------------------------------------------------

export const SPATIAL_ENGINE_HEALTH_STATES = [
  'POSTGIS_READY',
  'POSTGIS_SCHEMA_MISSING',
  'POSTGIS_UNAVAILABLE',
  'DETECTION_ERROR',
] as const;
export type SpatialEngineHealthState = (typeof SPATIAL_ENGINE_HEALTH_STATES)[number];

export interface SpatialEngineStatusDto {
  mode: 'POSTGIS' | 'FALLBACK_GEOJSON';
  postgisInstalled: boolean;
  postgisVersion: string | null;
  srid: 4326;
  health?: SpatialEngineHealthState;
  fallbackReason?: string | null;
  lastCheckedAt?: string;
  degraded?: boolean;
}

export interface GeographicUnmappedItemDto {
  entityType: 'DISTRICT' | 'ZONE' | 'PIPELINE' | 'ASSET' | 'METER' | 'LEAKAGE_HOTSPOT';
  entityId: string;
  entityCode: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  zoneId: string | null;
  reasonCode: GisQualityIssueCode;
  reasonDetail: string;
  dataOrigin: DataOrigin;
}

export interface GeographicOverviewDto {
  moduleVersion: typeof GIS_MODULE_VERSION;
  spatialEngine: SpatialEngineStatusDto;
  defaultBounds: BoundingBox;
  counts: {
    districts: number;
    zones: number;
    pipelines: number;
    assets: number;
    meters: number;
    leakageHotspots: number;
    unmappedCount: number;
    qualityIssueCount: number;
  };
  hasSchematicBoundaries: boolean;
  provenance: ProvenanceViewDto;
}

export interface GeographicDistrictFeatureDto {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  primaryUtilityCode: string;
  centerLat: number;
  centerLng: number;
  populationEst: number | null;
  boundaryGeojson: GeoJsonPolygon | GeoJsonMultiPolygon | null;
  geometrySource: 'BOUNDARY_GEOJSON' | 'CENTER_POINT_FALLBACK';
  isSchematicBoundary: boolean;
  zoneCount: number;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface GeographicDistrictsResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  items: readonly GeographicDistrictFeatureDto[];
  unmappedDistricts: readonly GeographicUnmappedItemDto[];
  truncated: boolean;
  provenance: ProvenanceViewDto;
}

export interface GeographicZoneFeatureDto {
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
  estimatedPopulation: number | null;
  estimatedConnections: number | null;
  meteredConnections: number | null;
  targetSupplyMld: number | null;
  centerLat: number;
  centerLng: number;
  boundaryGeojson: GeoJsonPolygon | null;
  geometryStatus: 'VALID' | 'INVALID' | 'MISSING';
  isSchematicBoundary: boolean;
  isActive: boolean;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface GeographicZonesResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  items: readonly GeographicZoneFeatureDto[];
  unmappedZones: readonly GeographicUnmappedItemDto[];
  truncated: boolean;
  provenance: ProvenanceViewDto;
}

export interface GeographicPipelineFeatureDto {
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
  geometryGeojson: GeoJsonLineString;
  isSchematicBoundary: boolean;
  isActive: boolean;
  hasPostgisGeom: boolean;
  dataOrigin: DataOrigin;
}

export interface GeographicAssetFeatureDto {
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

export interface GeographicMeterFeatureDto {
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

export interface GeographicInfrastructureResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  pipelines: readonly GeographicPipelineFeatureDto[];
  assets: readonly GeographicAssetFeatureDto[];
  meters: readonly GeographicMeterFeatureDto[];
  unmappedItems: readonly GeographicUnmappedItemDto[];
  truncated: {
    pipelines: boolean;
    assets: boolean;
    meters: boolean;
  };
  provenance: ProvenanceViewDto;
}

export interface GeographicLeakageHotspotDto {
  id: string;
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtId: string;
  districtCode: string;
  pipelineSegmentId: string | null;
  pipelineSegmentCode: string | null;
  meterId: string | null;
  meterCode: string | null;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  status: AnomalyStatus;
  isConfirmedLeak: boolean;
  priorityScore: number | null;
  priorityBand: SeverityLevel | null;
  confidenceScore: number | null;
  confidenceBand: PriorityConfidenceBand | null;
  estimatedExcessKl: number | null;
  estimatedExcessCalculationBasis: CalculationBasis;
  topCauseCategory: LossCauseCategory | null;
  topCauseWeightPct: number | null;
  hasUnresolvedConflict: boolean;
  unresolvedConflictCount: number;
  activeInspectionCode: string | null;
  activeInspectionStatus: InspectionStatus | null;
  detectedAt: string;
  locationPrecision: GisLocationPrecision;
  anchorPoint: GeoJsonPosition;
  anchorGeometry: GeoJsonLineString | GeoJsonPoint | null;
  dataOrigin: DataOrigin;
}

export interface GeographicLeakageHotspotsResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  items: readonly GeographicLeakageHotspotDto[];
  unmappedHotspots: readonly GeographicUnmappedItemDto[];
  truncated: boolean;
  totalMatching?: number;
  mappedCount?: number;
  unmappedCount?: number;
  duplicateCount?: number;
  provenance: ProvenanceViewDto;
}

export interface GeographicWaterOverlayZoneDto {
  zoneId: string;
  zoneCode: string;
  zoneNameEn: string;
  zoneNameTa: string;
  districtId: string;
  districtCode: string;
  centerLat: number;
  centerLng: number;
  boundaryGeojson: GeoJsonPolygon | null;
  isSchematicBoundary: boolean;
  sivKl: number | null;
  sivMld: number | null;
  targetSupplyMld: number | null;
  targetAttainmentPct: number | null;
  nrwPct: number | null;
  ufwPct: number | null;
  estimatedResidualRealLossKl: number | null;
  hasNegativeResidual: boolean;
  completenessPct: number | null;
  confidenceBand: string | null;
  balanceStatus: BalanceSnapshotStatus | string | null;
  calculationBasis: CalculationBasis;
  dataOrigin: DataOrigin;
}

export interface GeographicWaterOverlaysResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  metric: GisWaterOverlayMetric;
  periodStart: string | null;
  periodEnd: string | null;
  items: readonly GeographicWaterOverlayZoneDto[];
  unmappedZones: readonly GeographicUnmappedItemDto[];
  truncated?: boolean;
  provenance: ProvenanceViewDto;
}

export interface GeographicDataQualityIssueDto {
  entityType: 'DISTRICT' | 'ZONE' | 'PIPELINE' | 'ASSET' | 'METER' | 'LEAKAGE_HOTSPOT';
  entityId: string;
  entityCode: string;
  districtId: string;
  zoneId: string | null;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  code: GisQualityIssueCode;
  detail: string;
  dataOrigin: DataOrigin;
}

export interface GeographicDataQualityResponseDto {
  spatialEngine: SpatialEngineStatusDto;
  summary: {
    totalChecked: number;
    validCount: number;
    warningCount: number;
    invalidCount: number;
    missingDistrictBoundaries: number;
    missingZoneBoundaries: number;
    missingPipelineGeometries: number;
    missingPostgisGeomCount: number;
    unmappedAnomaliesCount: number;
    zoneCentroidFallbackCount: number;
  };
  issues: readonly GeographicDataQualityIssueDto[];
  truncated?: boolean;
  provenance: ProvenanceViewDto;
}

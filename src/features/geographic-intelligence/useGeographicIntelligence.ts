import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnomalyStatus, DataOrigin, SeverityLevel } from '../../../shared/enums.ts';
import type {
  BoundingBox,
  GeographicAssetFeatureDto,
  GeographicDataQualityResponseDto,
  GeographicDistrictFeatureDto,
  GeographicDistrictsResponseDto,
  GeographicInfrastructureResponseDto,
  GeographicLeakageHotspotDto,
  GeographicLeakageHotspotsResponseDto,
  GeographicMeterFeatureDto,
  GeographicOverviewDto,
  GeographicPipelineFeatureDto,
  GeographicUnmappedItemDto,
  GeographicWaterOverlaysResponseDto,
  GeographicZoneFeatureDto,
  GeographicZonesResponseDto,
  GisAssetType,
  GisPipeMaterial,
  GisWaterOverlayMetric,
} from '../../../shared/geographic-intelligence.ts';
import type { MeterOperationalStatus } from '../../../shared/leakage-prioritisation.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export type SelectedGeoFeature =
  | { kind: 'district'; data: GeographicDistrictFeatureDto }
  | { kind: 'zone'; data: GeographicZoneFeatureDto }
  | { kind: 'pipeline'; data: GeographicPipelineFeatureDto }
  | { kind: 'asset'; data: GeographicAssetFeatureDto }
  | { kind: 'meter'; data: GeographicMeterFeatureDto }
  | { kind: 'hotspot'; data: GeographicLeakageHotspotDto };

export interface GeographicLayerVisibility {
  districts: boolean;
  zones: boolean;
  pipelines: boolean;
  assets: boolean;
  meters: boolean;
  hotspots: boolean;
  waterOverlay: boolean;
}

export const DEFAULT_LAYER_VISIBILITY: GeographicLayerVisibility = {
  districts: true,
  zones: true,
  pipelines: true,
  assets: true,
  meters: true,
  hotspots: true,
  waterOverlay: false,
};

export interface GeographicFilterState {
  districtId: string;
  zoneId: string;
  dataOrigin: DataOrigin | '';
  priorityBand: SeverityLevel | '';
  hotspotStatus: AnomalyStatus | '';
  confirmedOnly: boolean;
  hasConflictOnly: boolean;
  pipeMaterial: GisPipeMaterial | '';
  assetType: GisAssetType | '';
  meterStatus: MeterOperationalStatus | '';
  overlayMetric: GisWaterOverlayMetric;
  startDate: string;
  endDate: string;
}

export const DEFAULT_GEOGRAPHIC_FILTERS: GeographicFilterState = {
  districtId: '',
  zoneId: '',
  dataOrigin: '',
  priorityBand: '',
  hotspotStatus: '',
  confirmedOnly: false,
  hasConflictOnly: false,
  pipeMaterial: '',
  assetType: '',
  meterStatus: '',
  overlayMetric: 'NRW_PCT',
  startDate: '',
  endDate: '',
};

function formatBbox(bbox: BoundingBox | null): string | null {
  if (!bbox) return null;
  return [
    bbox.minLng.toFixed(5),
    bbox.minLat.toFixed(5),
    bbox.maxLng.toFixed(5),
    bbox.maxLat.toFixed(5),
  ].join(',');
}

function buildSearch(paramsObj: Record<string, string | boolean | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(paramsObj)) {
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'boolean') {
      if (val) params.set(key, 'true');
    } else {
      params.set(key, val);
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useGeographicIntelligence(
  filters: GeographicFilterState,
  options: {
    canReadLeakage: boolean;
    canReadWaterBalance: boolean;
  },
) {
  const { firebaseUser } = useAuth();
  const [viewportBbox, setViewportBbox] = useState<BoundingBox | null>(null);
  const [debouncedBbox, setDebouncedBbox] = useState<BoundingBox | null>(null);

  const [overview, setOverview] = useState<GeographicOverviewDto | null>(null);
  const [districts, setDistricts] = useState<GeographicDistrictsResponseDto | null>(null);
  const [zones, setZones] = useState<GeographicZonesResponseDto | null>(null);
  const [infrastructure, setInfrastructure] =
    useState<GeographicInfrastructureResponseDto | null>(null);
  const [hotspots, setHotspots] = useState<GeographicLeakageHotspotsResponseDto | null>(null);
  const [waterOverlays, setWaterOverlays] = useState<GeographicWaterOverlaysResponseDto | null>(
    null,
  );
  const [dataQuality, setDataQuality] = useState<GeographicDataQualityResponseDto | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  // 300ms debounce for interactive map pan/zoom viewport updates
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedBbox(viewportBbox);
    }, 300);
    return () => clearTimeout(timer);
  }, [viewportBbox]);

  const refresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  const clearBbox = useCallback(() => {
    setViewportBbox(null);
    setDebouncedBbox(null);
  }, []);

  useEffect(() => {
    let active = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    async function load() {
      if (!firebaseUser) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorCode(null);
      setErrorMessage(null);

      try {
        const idToken = await firebaseUser.getIdToken();
        if (!active || controller.signal.aborted) return;

        const bboxParam = formatBbox(debouncedBbox);
        const baseQs = buildSearch({
          districtId: filters.districtId,
          zoneId: filters.zoneId,
          dataOrigin: filters.dataOrigin,
        });
        const scopedBboxQs = buildSearch({
          bbox: bboxParam,
          districtId: filters.districtId,
          zoneId: filters.zoneId,
          dataOrigin: filters.dataOrigin,
        });
        const infraQs = buildSearch({
          bbox: bboxParam,
          districtId: filters.districtId,
          zoneId: filters.zoneId,
          dataOrigin: filters.dataOrigin,
          pipeMaterial: filters.pipeMaterial,
          assetType: filters.assetType,
          meterStatus: filters.meterStatus,
        });
        const hotspotQs = buildSearch({
          bbox: bboxParam,
          districtId: filters.districtId,
          zoneId: filters.zoneId,
          dataOrigin: filters.dataOrigin,
          priorityBand: filters.priorityBand,
          status: filters.hotspotStatus,
          confirmedOnly: filters.confirmedOnly,
          hasConflictOnly: filters.hasConflictOnly,
        });
        const overlayQs = buildSearch({
          bbox: bboxParam,
          districtId: filters.districtId,
          zoneId: filters.zoneId,
          dataOrigin: filters.dataOrigin,
          metric: filters.overlayMetric,
          startDate: filters.startDate,
          endDate: filters.endDate,
        });

        const reqOpts = { method: 'GET' as const, idToken, signal: controller.signal };

        const [ovRes, distRes, zoneRes, infraRes, dqRes, hotspotRes, overlayRes] =
          await Promise.all([
            apiRequest<GeographicOverviewDto>(`/api/v1/geographic/overview${baseQs}`, reqOpts),
            apiRequest<GeographicDistrictsResponseDto>(
              `/api/v1/geographic/districts${scopedBboxQs}`,
              reqOpts,
            ),
            apiRequest<GeographicZonesResponseDto>(
              `/api/v1/geographic/zones${scopedBboxQs}`,
              reqOpts,
            ),
            apiRequest<GeographicInfrastructureResponseDto>(
              `/api/v1/geographic/infrastructure${infraQs}`,
              reqOpts,
            ),
            apiRequest<GeographicDataQualityResponseDto>(
              `/api/v1/geographic/data-quality${baseQs}`,
              reqOpts,
            ),
            options.canReadLeakage
              ? apiRequest<GeographicLeakageHotspotsResponseDto>(
                  `/api/v1/geographic/leakage-hotspots${hotspotQs}`,
                  reqOpts,
                )
              : Promise.resolve(null),
            options.canReadWaterBalance
              ? apiRequest<GeographicWaterOverlaysResponseDto>(
                  `/api/v1/geographic/water-overlays${overlayQs}`,
                  reqOpts,
                )
              : Promise.resolve(null),
          ]);

        if (!active || controller.signal.aborted) return;

        setOverview(ovRes.data);
        setDistricts(distRes.data);
        setZones(zoneRes.data);
        setInfrastructure(infraRes.data);
        setDataQuality(dqRes.data);
        setHotspots(hotspotRes ? hotspotRes.data : null);
        setWaterOverlays(overlayRes ? overlayRes.data : null);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (error instanceof ApiClientError) {
          setErrorCode(error.code);
          setErrorMessage(error.message);
        } else {
          setErrorCode('NETWORK_ERROR');
          setErrorMessage(error instanceof Error ? error.message : 'Network error');
        }
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    firebaseUser,
    filters,
    debouncedBbox,
    options.canReadLeakage,
    options.canReadWaterBalance,
    refreshTick,
  ]);

  const unmappedRecords: GeographicUnmappedItemDto[] = [
    ...(districts?.unmappedDistricts ?? []),
    ...(zones?.unmappedZones ?? []),
    ...(infrastructure?.unmappedItems ?? []),
    ...(hotspots?.unmappedHotspots ?? []),
  ];

  const hasSchematicBoundaries =
    Boolean(overview?.hasSchematicBoundaries) ||
    Boolean(zones?.items.some((z) => z.isSchematicBoundary)) ||
    Boolean(infrastructure?.pipelines.some((p) => p.isSchematicBoundary));

  const hasSyntheticData = Boolean(overview?.provenance.hasSyntheticData);

  return {
    overview,
    districts,
    zones,
    infrastructure,
    hotspots,
    waterOverlays,
    dataQuality,
    unmappedRecords,
    hasSchematicBoundaries,
    hasSyntheticData,
    loading,
    errorCode,
    errorMessage,
    viewportBbox: debouncedBbox,
    setViewportBbox,
    clearBbox,
    refresh,
  };
}

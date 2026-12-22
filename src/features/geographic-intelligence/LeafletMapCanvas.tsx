import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  TN_BOUNDS,
  type BoundingBox,
  type GeoJsonLineString,
  type GeoJsonMultiPolygon,
  type GeoJsonPolygon,
  type GeographicAssetFeatureDto,
  type GeographicDistrictFeatureDto,
  type GeographicLeakageHotspotDto,
  type GeographicMeterFeatureDto,
  type GeographicPipelineFeatureDto,
  type GeographicWaterOverlayZoneDto,
  type GeographicZoneFeatureDto,
  type GisWaterOverlayMetric,
} from '../../../shared/geographic-intelligence.ts';
import type { Messages } from '../../i18n/index.ts';
import type {
  GeographicLayerVisibility,
  SelectedGeoFeature,
} from './useGeographicIntelligence.ts';

export interface LeafletMapCanvasProps {
  defaultBounds: BoundingBox;
  districts: readonly GeographicDistrictFeatureDto[];
  zones: readonly GeographicZoneFeatureDto[];
  pipelines: readonly GeographicPipelineFeatureDto[];
  assets: readonly GeographicAssetFeatureDto[];
  meters: readonly GeographicMeterFeatureDto[];
  hotspots: readonly GeographicLeakageHotspotDto[];
  waterOverlays: readonly GeographicWaterOverlayZoneDto[];
  overlayMetric: GisWaterOverlayMetric;
  layers: GeographicLayerVisibility;
  locale: SupportedLocale;
  zoomTrigger: number;
  visible?: boolean;
  t: Messages;
  onSelectFeature: (feature: SelectedGeoFeature) => void;
  onBoundsChange: (bbox: BoundingBox) => void;
}

/** Convert RFC 7946 [lng, lat] to Leaflet [lat, lng]. */
function toLatLng(pos: readonly [number, number]): [number, number] {
  return [pos[1], pos[0]];
}

function polygonToLatLngs(geom: GeoJsonPolygon): [number, number][][] {
  return geom.coordinates.map((ring) => ring.map(toLatLng));
}

function multiPolygonToLatLngs(geom: GeoJsonMultiPolygon): [number, number][][][] {
  return geom.coordinates.map((poly) => poly.map((ring) => ring.map(toLatLng)));
}

function lineToLatLngs(geom: GeoJsonLineString): [number, number][] {
  return geom.coordinates.map(toLatLng);
}

/**
 * Security helper: build tooltip DOM node exclusively with textContent.
 * Zero raw HTML string concatenation to prevent XSS via DB-sourced strings.
 */
function buildSafeTooltipNode(title: string, lines: readonly string[]): HTMLElement {
  const container = document.createElement('div');
  container.className = 'space-y-0.5 text-xs';

  const heading = document.createElement('div');
  heading.className = 'font-semibold text-slate-900';
  heading.textContent = title;
  container.appendChild(heading);

  for (const line of lines) {
    const row = document.createElement('div');
    row.className = 'text-[11px] text-slate-600';
    row.textContent = line;
    container.appendChild(row);
  }
  return container;
}

/** Create an inline SVG Leaflet divIcon without relying on default PNG asset URLs. */
function createSvgIcon(svgMarkup: string, size: number, ariaLabel: string): L.DivIcon {
  const half = size / 2;
  return L.divIcon({
    className: 'neerguard-gis-marker',
    html: `<span role="img" aria-label="${ariaLabel.replace(/"/g, '&quot;')}" style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">${svgMarkup}</span>`,
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

function overlayColor(metric: GisWaterOverlayMetric, zone: GeographicWaterOverlayZoneDto): string {
  let value: number | null = null;
  if (metric === 'NRW_PCT') value = zone.nrwPct;
  else if (metric === 'RESIDUAL_REAL_LOSS_KL') value = zone.estimatedResidualRealLossKl;
  else if (metric === 'SIV_MLD') value = zone.sivMld;
  else if (metric === 'TARGET_ATTAINMENT_PCT') value = zone.targetAttainmentPct;
  else if (metric === 'COMPLETENESS_PCT') value = zone.completenessPct;

  if (value === null || !Number.isFinite(value)) return '#94a3b8';

  if (metric === 'NRW_PCT') {
    if (value >= 35) return '#b91c1c';
    if (value >= 25) return '#d97706';
    if (value >= 15) return '#0f766e';
    return '#15803d';
  }
  if (metric === 'RESIDUAL_REAL_LOSS_KL') {
    if (value >= 200) return '#c2410c';
    if (value >= 75) return '#ea580c';
    if (value >= 20) return '#f59e0b';
    return '#0d9488';
  }
  if (metric === 'TARGET_ATTAINMENT_PCT' || metric === 'COMPLETENESS_PCT') {
    if (value >= 90) return '#15803d';
    if (value >= 75) return '#0f766e';
    if (value >= 55) return '#d97706';
    return '#b91c1c';
  }
  // SIV_MLD
  if (value >= 20) return '#1e3a8a';
  if (value >= 10) return '#1d4ed8';
  if (value >= 4) return '#0284c7';
  return '#38bdf8';
}

function formatOverlayValue(
  metric: GisWaterOverlayMetric,
  zone: GeographicWaterOverlayZoneDto,
): string {
  if (metric === 'NRW_PCT') return zone.nrwPct !== null ? `${zone.nrwPct.toFixed(1)}%` : '—';
  if (metric === 'RESIDUAL_REAL_LOSS_KL') {
    return zone.estimatedResidualRealLossKl !== null
      ? `${zone.estimatedResidualRealLossKl.toFixed(1)} kL`
      : '—';
  }
  if (metric === 'SIV_MLD') return zone.sivMld !== null ? `${zone.sivMld.toFixed(2)} MLD` : '—';
  if (metric === 'TARGET_ATTAINMENT_PCT') {
    return zone.targetAttainmentPct !== null ? `${zone.targetAttainmentPct.toFixed(1)}%` : '—';
  }
  return zone.completenessPct !== null ? `${zone.completenessPct.toFixed(1)}%` : '—';
}

export function LeafletMapCanvas({
  defaultBounds,
  districts,
  zones,
  pipelines,
  assets,
  meters,
  hotspots,
  waterOverlays,
  overlayMetric,
  layers,
  locale,
  zoomTrigger,
  visible = true,
  t,
  onSelectFeature,
  onBoundsChange,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const suppressMoveRef = useRef(false);
  const needsInitialFitRef = useRef(false);
  const invalidateFnRef = useRef<((includeSettling?: boolean) => void) | null>(null);
  const [tileError, setTileError] = useState(false);

  const onBoundsChangeRef = useRef(onBoundsChange);
  onBoundsChangeRef.current = onBoundsChange;

  const onSelectFeatureRef = useRef(onSelectFeature);
  onSelectFeatureRef.current = onSelectFeature;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      zoomControl: true,
      preferCanvas: true,
      minZoom: 5,
      maxZoom: 18,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });

    tileLayer.on('tileerror', () => {
      setTileError(true);
    });
    tileLayer.on('tileload', () => {
      setTileError(false);
    });

    tileLayer.addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const initBounds = L.latLngBounds(
      [TN_BOUNDS.minLat, TN_BOUNDS.minLng],
      [TN_BOUNDS.maxLat, TN_BOUNDS.maxLng],
    );

    const hasUsableDimensions = () => el.clientWidth > 0 && el.clientHeight > 0;

    let rafId: number | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let suppressTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const releaseSuppressSoon = (delayMs = 60) => {
      if (suppressTimer !== null) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressTimer = null;
        if (!disposed) suppressMoveRef.current = false;
      }, delayMs);
    };

    const runInvalidateNow = () => {
      if (disposed || !hasUsableDimensions()) return;
      suppressMoveRef.current = true;
      map.invalidateSize({ animate: false, pan: false });
      if (needsInitialFitRef.current) {
        needsInitialFitRef.current = false;
        map.fitBounds(initBounds, { padding: [24, 24] });
      }
      releaseSuppressSoon(60);
    };

    const scheduleInvalidate = (includeSettling = false) => {
      if (disposed) return;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          runInvalidateNow();
        });
      } else {
        runInvalidateNow();
      }
      if (includeSettling) {
        if (settleTimer !== null) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          settleTimer = null;
          runInvalidateNow();
        }, 200);
      }
    };

    invalidateFnRef.current = scheduleInvalidate;

    suppressMoveRef.current = true;
    if (hasUsableDimensions()) {
      map.fitBounds(initBounds, { padding: [24, 24] });
      needsInitialFitRef.current = false;
    } else {
      needsInitialFitRef.current = true;
    }
    releaseSuppressSoon(50);

    const handleMoveEnd = () => {
      if (suppressMoveRef.current) return;
      const b = map.getBounds();
      const bbox: BoundingBox = {
        minLng: Math.max(-180, b.getWest()),
        minLat: Math.max(-90, b.getSouth()),
        maxLng: Math.min(180, b.getEast()),
        maxLat: Math.min(90, b.getNorth()),
      };
      if (
        bbox.maxLng > bbox.minLng &&
        bbox.maxLat > bbox.minLat &&
        bbox.maxLng - bbox.minLng <= 12 &&
        bbox.maxLat - bbox.minLat <= 12
      ) {
        onBoundsChangeRef.current(bbox);
      }
    };

    const handleWindowResize = () => {
      scheduleInvalidate(true);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        scheduleInvalidate(true);
      });
      resizeObserver.observe(el);
    }

    map.on('moveend', handleMoveEnd);
    window.addEventListener('resize', handleWindowResize);

    // Handle delayed rendering / flex layout settling right after initial mount.
    scheduleInvalidate(true);

    return () => {
      disposed = true;
      invalidateFnRef.current = null;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (settleTimer !== null) clearTimeout(settleTimer);
      if (suppressTimer !== null) clearTimeout(suppressTimer);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleWindowResize);
      map.off('moveend', handleMoveEnd);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Recompute Leaflet viewport when returning from a hidden tab without remounting the map.
  useEffect(() => {
    if (!visible) return;
    invalidateFnRef.current?.(true);
  }, [visible]);

  // Re-fit bounds when user clicks "Zoom to Scope"
  useEffect(() => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!map || !el || zoomTrigger === 0) return;
    if (el.clientWidth === 0 || el.clientHeight === 0) return;
    suppressMoveRef.current = true;
    const bounds = L.latLngBounds(
      [defaultBounds.minLat, defaultBounds.minLng],
      [defaultBounds.maxLat, defaultBounds.maxLng],
    );
    map.invalidateSize({ animate: false, pan: false });
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
    const timer = setTimeout(() => {
      suppressMoveRef.current = false;
    }, 100);
    return () => clearTimeout(timer);
  }, [zoomTrigger, defaultBounds]);

  // Synchronize vector layers cleanly
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const gt = t.geographicIntelligence;

    // 1. Districts (boundary if available, otherwise center point marker — never fabricate polygon)
    if (layers.districts) {
      for (const dist of districts) {
        const name = locale === 'ta' ? dist.nameTa : dist.nameEn;
        if (dist.boundaryGeojson) {
          const latlngs =
            dist.boundaryGeojson.type === 'Polygon'
              ? polygonToLatLngs(dist.boundaryGeojson)
              : multiPolygonToLatLngs(dist.boundaryGeojson);
          const poly = L.polygon(latlngs, {
            color: '#1b365d',
            weight: 2,
            fillColor: '#1b365d',
            fillOpacity: 0.04,
            dashArray: dist.isSchematicBoundary ? '6 4' : undefined,
          });
          poly.bindTooltip(
            buildSafeTooltipNode(`${name} (${dist.code})`, [
              `${gt.kpis.zones}: ${dist.zoneCount}`,
              dist.dataOrigin,
            ]),
            { sticky: true },
          );
          poly.on('click', () => onSelectFeatureRef.current({ kind: 'district', data: dist }));
          poly.addTo(group);
        } else {
          const icon = createSvgIcon(
            `<svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="7" fill="#1b365d" fill-opacity="0.18" stroke="#1b365d" stroke-width="2" stroke-dasharray="3 2"/><circle cx="10" cy="10" r="2.5" fill="#1b365d"/></svg>`,
            20,
            `${name} (${dist.code})`,
          );
          const marker = L.marker([dist.centerLat, dist.centerLng], { icon });
          marker.bindTooltip(
            buildSafeTooltipNode(`${name} (${dist.code})`, [
              gt.drawer.centerPointTag,
              `${gt.kpis.zones}: ${dist.zoneCount}`,
            ]),
          );
          marker.on('click', () => onSelectFeatureRef.current({ kind: 'district', data: dist }));
          marker.addTo(group);
        }
      }
    }

    // 2. Water Intelligence Overlay (choropleth over zone polygons)
    if (layers.waterOverlay) {
      for (const ov of waterOverlays) {
        if (!ov.boundaryGeojson) continue;
        const fill = overlayColor(overlayMetric, ov);
        const name = locale === 'ta' ? ov.zoneNameTa : ov.zoneNameEn;
        const poly = L.polygon(polygonToLatLngs(ov.boundaryGeojson), {
          color: fill,
          weight: 2,
          fillColor: fill,
          fillOpacity: 0.36,
          dashArray: ov.isSchematicBoundary ? '5 4' : undefined,
        });
        poly.bindTooltip(
          buildSafeTooltipNode(`${name} (${ov.zoneCode})`, [
            `${gt.overlayMetrics[overlayMetric]}: ${formatOverlayValue(overlayMetric, ov)}`,
            `${gt.drawer.calculationBasis}: ${gt.calculationBases[ov.calculationBasis]}`,
            ov.isSchematicBoundary ? gt.drawer.schematicTag : gt.drawer.surveyedTag,
          ]),
          { sticky: true },
        );
        const matchedZone = zones.find((z) => z.id === ov.zoneId);
        if (matchedZone) {
          poly.on('click', () => onSelectFeatureRef.current({ kind: 'zone', data: matchedZone }));
        }
        poly.addTo(group);
      }
    }

    // 3. Distribution Zone Polygons
    if (layers.zones) {
      for (const zone of zones) {
        if (!zone.boundaryGeojson) continue;
        const name = locale === 'ta' ? zone.nameTa : zone.nameEn;
        const poly = L.polygon(polygonToLatLngs(zone.boundaryGeojson), {
          color: '#0284c7',
          weight: 1.5,
          fillColor: '#0ea5e9',
          fillOpacity: layers.waterOverlay ? 0.02 : 0.1,
          dashArray: zone.isSchematicBoundary ? '5 4' : undefined,
        });
        poly.bindTooltip(
          buildSafeTooltipNode(`${name} (${zone.code})`, [
            zone.isSchematicBoundary ? gt.drawer.schematicTag : gt.drawer.surveyedTag,
            zone.dataOrigin,
          ]),
          { sticky: true },
        );
        poly.on('click', () => onSelectFeatureRef.current({ kind: 'zone', data: zone }));
        poly.addTo(group);
      }
    }

    // 4. Pipeline Segments
    if (layers.pipelines) {
      for (const pipe of pipelines) {
        const name = locale === 'ta' ? pipe.nameTa : pipe.nameEn;
        const stroke =
          pipe.conditionScore !== null && pipe.conditionScore < 50
            ? '#dc2626'
            : pipe.conditionScore !== null && pipe.conditionScore < 70
              ? '#d97706'
              : '#334155';
        const line = L.polyline(lineToLatLngs(pipe.geometryGeojson), {
          color: stroke,
          weight: pipe.diameterMm >= 300 ? 4 : 2.5,
          opacity: 0.9,
          dashArray: pipe.isSchematicBoundary ? '6 3' : undefined,
        });
        line.bindTooltip(
          buildSafeTooltipNode(`${pipe.segmentCode} — ${name}`, [
            `${pipe.material} · ${pipe.diameterMm}mm · ${Math.round(pipe.lengthM)}m`,
            pipe.dataOrigin,
          ]),
          { sticky: true },
        );
        line.on('click', () => onSelectFeatureRef.current({ kind: 'pipeline', data: pipe }));
        line.addTo(group);
      }
    }

    // 5. Infrastructure Assets
    if (layers.assets) {
      for (const asset of assets) {
        const name = locale === 'ta' ? asset.nameTa : asset.nameEn;
        const icon = createSvgIcon(
          `<svg width="16" height="16" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="12" height="12" rx="2" fill="#4f46e5" stroke="#ffffff" stroke-width="1.5"/></svg>`,
          16,
          `${asset.assetCode} ${name}`,
        );
        const marker = L.marker([asset.lat, asset.lng], { icon });
        marker.bindTooltip(
          buildSafeTooltipNode(`${asset.assetCode} — ${name}`, [
            gt.assetTypes[asset.assetType],
            asset.zoneCode,
          ]),
        );
        marker.on('click', () => onSelectFeatureRef.current({ kind: 'asset', data: asset }));
        marker.addTo(group);
      }
    }

    // 6. Flow Meters
    if (layers.meters) {
      for (const meter of meters) {
        const fill =
          meter.status === 'ACTIVE'
            ? '#059669'
            : meter.status === 'FAULTY'
              ? '#dc2626'
              : '#d97706';
        const icon = createSvgIcon(
          `<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><circle cx="7" cy="7" r="5" fill="${fill}" stroke="#ffffff" stroke-width="1.5"/></svg>`,
          14,
          meter.meterCode,
        );
        const marker = L.marker([meter.lat, meter.lng], { icon });
        marker.bindTooltip(
          buildSafeTooltipNode(meter.meterCode, [
            gt.meterTypes[meter.meterType],
            gt.meterStatuses[meter.status],
          ]),
        );
        marker.on('click', () => onSelectFeatureRef.current({ kind: 'meter', data: meter }));
        marker.addTo(group);
      }
    }

    // 7. Stage 8 Leakage Hotspots
    if (layers.hotspots) {
      for (const spot of hotspots) {
        const fill = spot.hasUnresolvedConflict
          ? '#9333ea'
          : spot.isConfirmedLeak
            ? '#dc2626'
            : '#f59e0b';
        const dashed = spot.locationPrecision === 'ZONE_CENTROID';
        const svg = spot.hasUnresolvedConflict
          ? `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><polygon points="11,2 20,11 11,20 2,11" fill="${fill}" stroke="#ffffff" stroke-width="2"${dashed ? ' stroke-dasharray="3 2"' : ''}/></svg>`
          : `<svg width="22" height="22" viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="8" fill="${fill}" fill-opacity="0.92" stroke="#ffffff" stroke-width="2"${dashed ? ' stroke-dasharray="3 2"' : ''}/><circle cx="11" cy="11" r="2.5" fill="#ffffff"/></svg>`;
        const icon = createSvgIcon(svg, 22, `${spot.anomalyType} ${spot.zoneCode}`);
        const marker = L.marker([spot.anchorPoint[1], spot.anchorPoint[0]], { icon });
        marker.bindTooltip(
          buildSafeTooltipNode(
            `${gt.anomalyTypes[spot.anomalyType]} (${spot.zoneCode})`,
            [
              `${gt.anomalyStatuses[spot.status]} · ${gt.severityBands[spot.priorityBand ?? spot.severity]}`,
              gt.locationPrecisions[spot.locationPrecision],
              spot.priorityScore !== null
                ? `${gt.drawer.priorityScore}: ${spot.priorityScore.toFixed(1)}`
                : gt.drawer.none,
            ],
          ),
        );
        marker.on('click', () => onSelectFeatureRef.current({ kind: 'hotspot', data: spot }));
        marker.addTo(group);
      }
    }
  }, [
    districts,
    zones,
    pipelines,
    assets,
    meters,
    hotspots,
    waterOverlays,
    overlayMetric,
    layers,
    locale,
    t,
  ]);

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-md border border-border-default bg-surface-subtle">
      {tileError ? (
        <div
          role="status"
          className="absolute left-3 top-3 z-[500] max-w-md rounded-sm border border-status-warning-border bg-status-warning-bg px-3 py-1.5 text-[11px] text-status-warning-fg shadow-sm"
        >
          {t.geographicIntelligence.banners.tileError}
        </div>
      ) : null}
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label={t.geographicIntelligence.title}
      />
    </div>
  );
}

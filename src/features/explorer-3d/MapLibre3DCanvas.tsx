import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Compass } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  OPENFREEMAP_BASEMAP_STYLES,
  TERRARIUM_DEM_SOURCE,
  TN_EXPLORER_INITIAL_CAMERA,
  type ExplorerBasemapId,
  type PublicExplorerDistrictSummaryDto,
  type PublicExplorerMarkerDto,
} from '../../../shared/gis-explorer.ts';
import type { Messages } from '../../i18n/index.ts';
import type { ExplorerCameraCommand, ExplorerLayerState } from './useExplorer3D.ts';

const HILLSHADE_LAYER_ID = 'neerguard-hillshade';
const BUILDINGS_3D_LAYER_ID = 'neerguard-3d-buildings';
const WATER_EMPHASIS_LAYER_ID = 'neerguard-water-emphasis';
const WATERWAY_EMPHASIS_LAYER_ID = 'neerguard-waterway-emphasis';

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

function findVectorSourceId(map: maplibregl.Map): string | null {
  const style = map.getStyle();
  if (!style?.sources) return null;
  if ('openmaptiles' in style.sources) return 'openmaptiles';
  for (const [id, src] of Object.entries(style.sources)) {
    if (src && typeof src === 'object' && 'type' in src && src.type === 'vector') return id;
  }
  return null;
}

function findFirstSymbolLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;
  for (const layer of layers) {
    if (layer.type === 'symbol') return layer.id;
  }
  return undefined;
}

function isInfrastructureCategoryVisible(
  category: PublicExplorerMarkerDto['category'],
  layers: ExplorerLayerState,
): boolean {
  if (category === 'RESERVOIR') return layers.reservoirsDams;
  if (category === 'TREATMENT_PLANT') return layers.waterTreatmentPlants;
  if (category === 'PUMPING_STATION') return layers.pumpingStations;
  return layers.distributionInfrastructure;
}

function buildMarkerElement(
  kind: 'district' | 'infra_verified' | 'infra_demo',
  label: string,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', label);
  btn.style.cursor = 'pointer';
  btn.style.padding = '0';
  btn.style.borderRadius = '9999px';
  btn.style.transition = 'transform 120ms ease';

  if (kind === 'district') {
    btn.style.width = '10px';
    btn.style.height = '10px';
    btn.style.backgroundColor = '#16324f';
    btn.style.border = '2px solid #ffffff';
    btn.style.boxShadow = '0 1px 4px rgba(15, 23, 42, 0.35)';
  } else if (kind === 'infra_demo') {
    btn.style.width = '16px';
    btn.style.height = '16px';
    btn.style.backgroundColor = '#b45309';
    btn.style.border = '2px solid #fef3c7';
    btn.style.boxShadow = '0 2px 6px rgba(180, 83, 9, 0.45)';
  } else {
    btn.style.width = '16px';
    btn.style.height = '16px';
    btn.style.backgroundColor = '#0b6e75';
    btn.style.border = '2px solid #ffffff';
    btn.style.boxShadow = '0 2px 6px rgba(11, 110, 117, 0.45)';
  }

  btn.addEventListener('mouseenter', () => {
    btn.style.transform = 'scale(1.28)';
  });
  btn.addEventListener('mouseleave', () => {
    btn.style.transform = 'scale(1)';
  });
  return btn;
}

function buildSafePopupContent(title: string, subtitle: string, meta?: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.fontFamily = 'inherit';
  wrapper.style.fontSize = '12px';
  wrapper.style.lineHeight = '1.4';
  wrapper.style.color = '#16324f';
  wrapper.style.maxWidth = '220px';

  const titleEl = document.createElement('div');
  titleEl.textContent = title;
  titleEl.style.fontWeight = '600';
  wrapper.appendChild(titleEl);

  const subEl = document.createElement('div');
  subEl.textContent = subtitle;
  subEl.style.color = '#475569';
  subEl.style.marginTop = '2px';
  wrapper.appendChild(subEl);

  if (meta) {
    const metaEl = document.createElement('div');
    metaEl.textContent = meta;
    metaEl.style.color = '#0b6e75';
    metaEl.style.fontSize = '11px';
    metaEl.style.marginTop = '4px';
    wrapper.appendChild(metaEl);
  }
  return wrapper;
}

export interface MapLibre3DCanvasProps {
  basemap: ExplorerBasemapId;
  layers: ExplorerLayerState;
  exaggeration: number;
  districts: readonly PublicExplorerDistrictSummaryDto[];
  infrastructureMarkers: readonly PublicExplorerMarkerDto[];
  cameraCommand: ExplorerCameraCommand | null;
  pitchPreset?: { mode: '2d' | '3d'; id: number } | null;
  locale: SupportedLocale;
  t: Messages;
  onSelectDistrict: (code: string) => void;
  onSelectMarker: (assetRef: string) => void;
  onTerrainFallback2D?: () => void;
}

interface LiveCameraReadout {
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export function MapLibre3DCanvas({
  basemap,
  layers,
  exaggeration,
  districts,
  infrastructureMarkers,
  cameraCommand,
  pitchPreset,
  locale,
  t,
  onSelectDistrict,
  onSelectMarker,
  onTerrainFallback2D,
}: MapLibre3DCanvasProps) {
  const et = t.portal.explorer3d;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const districtMarkersRef = useRef<maplibregl.Marker[]>([]);
  const infraMarkersRef = useRef<maplibregl.Marker[]>([]);
  const layersRef = useRef(layers);
  const exaggerationRef = useRef(exaggeration);
  const currentStyleRef = useRef<ExplorerBasemapId>(basemap);

  const [webglAvailable] = useState<boolean>(() => detectWebGLSupport());
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [camera, setCamera] = useState<LiveCameraReadout>({
    lat: TN_EXPLORER_INITIAL_CAMERA.center[1],
    lng: TN_EXPLORER_INITIAL_CAMERA.center[0],
    zoom: TN_EXPLORER_INITIAL_CAMERA.zoom,
    pitch: TN_EXPLORER_INITIAL_CAMERA.pitch,
    bearing: TN_EXPLORER_INITIAL_CAMERA.bearing,
  });

  layersRef.current = layers;
  exaggerationRef.current = exaggeration;

  const applyOverlaysAndTerrain = (map: maplibregl.Map) => {
    const activeLayers = layersRef.current;
    const activeExaggeration = exaggerationRef.current;

    // 1. Add free AWS Open Data / Tilezen Terrarium DEM source
    let demAvailable = false;
    try {
      if (!map.getSource(TERRARIUM_DEM_SOURCE.id)) {
        map.addSource(TERRARIUM_DEM_SOURCE.id, {
          type: 'raster-dem',
          tiles: [...TERRARIUM_DEM_SOURCE.tiles],
          tileSize: TERRARIUM_DEM_SOURCE.tileSize,
          encoding: TERRARIUM_DEM_SOURCE.encoding,
          maxzoom: TERRARIUM_DEM_SOURCE.maxzoom,
          attribution: TERRARIUM_DEM_SOURCE.attribution,
        });
      }
      demAvailable = Boolean(map.getSource(TERRARIUM_DEM_SOURCE.id));
    } catch {
      demAvailable = false;
    }

    // 2. Apply 3D terrain elevation with graceful 2D fallback if unavailable
    if (activeLayers.terrain3D && demAvailable) {
      try {
        map.setTerrain({ source: TERRARIUM_DEM_SOURCE.id, exaggeration: activeExaggeration });
      } catch {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, duration: 400 });
        onTerrainFallback2D?.();
      }
    } else {
      map.setTerrain(null);
    }

    const firstSymbol = findFirstSymbolLayerId(map);

    // 3. Hillshade layer derived from Terrarium DEM
    if (demAvailable) {
      if (!map.getLayer(HILLSHADE_LAYER_ID)) {
        try {
          map.addLayer(
            {
              id: HILLSHADE_LAYER_ID,
              type: 'hillshade',
              source: TERRARIUM_DEM_SOURCE.id,
              layout: { visibility: activeLayers.hillshade ? 'visible' : 'none' },
              paint: {
                'hillshade-exaggeration': 0.45,
                'hillshade-shadow-color': '#1e3a5f',
                'hillshade-highlight-color': '#f8fafc',
                'hillshade-accent-color': '#0b6e75',
              },
            },
            firstSymbol,
          );
        } catch {
          // Safe ignore when style lacks compatible rendering context
        }
      } else {
        map.setLayoutProperty(
          HILLSHADE_LAYER_ID,
          'visibility',
          activeLayers.hillshade ? 'visible' : 'none',
        );
      }
    }

    const vectorSourceId = findVectorSourceId(map);
    if (vectorSourceId) {
      // 4a. Lakes & ponds polygons (OSM community features)
      if (!map.getLayer(WATER_EMPHASIS_LAYER_ID)) {
        try {
          map.addLayer(
            {
              id: WATER_EMPHASIS_LAYER_ID,
              type: 'fill',
              source: vectorSourceId,
              'source-layer': 'water',
              layout: { visibility: activeLayers.lakesPonds ? 'visible' : 'none' },
              paint: {
                'fill-color': '#0e7490',
                'fill-opacity': 0.36,
                'fill-outline-color': '#0b6e75',
              },
            },
            firstSymbol,
          );
        } catch {
          // Style may omit `water` source-layer.
        }
      } else {
        map.setLayoutProperty(
          WATER_EMPHASIS_LAYER_ID,
          'visibility',
          activeLayers.lakesPonds ? 'visible' : 'none',
        );
      }

      // 4b. Rivers & waterways lines (OSM community features)
      if (!map.getLayer(WATERWAY_EMPHASIS_LAYER_ID)) {
        try {
          map.addLayer(
            {
              id: WATERWAY_EMPHASIS_LAYER_ID,
              type: 'line',
              source: vectorSourceId,
              'source-layer': 'waterway',
              layout: {
                visibility: activeLayers.riversWaterways ? 'visible' : 'none',
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': '#0b6e75',
                'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 12, 2.3, 16, 3.8],
                'line-opacity': 0.78,
              },
            },
            firstSymbol,
          );
        } catch {
          // Style may omit `waterway` source-layer.
        }
      } else {
        map.setLayoutProperty(
          WATERWAY_EMPHASIS_LAYER_ID,
          'visibility',
          activeLayers.riversWaterways ? 'visible' : 'none',
        );
      }

      // 5. Real 3D Building Extrusions from OpenFreeMap / OpenMapTiles `building` layer
      if (!map.getLayer(BUILDINGS_3D_LAYER_ID)) {
        try {
          map.addLayer(
            {
              id: BUILDINGS_3D_LAYER_ID,
              type: 'fill-extrusion',
              source: vectorSourceId,
              'source-layer': 'building',
              minzoom: 12.5,
              layout: { visibility: activeLayers.buildings3D ? 'visible' : 'none' },
              paint: {
                'fill-extrusion-color': [
                  'interpolate',
                  ['linear'],
                  ['coalesce', ['get', 'render_height'], 6],
                  0,
                  '#cbd5e1',
                  18,
                  '#94a3b8',
                  45,
                  '#64748b',
                ],
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
                'fill-extrusion-opacity': 0.78,
              },
            },
            firstSymbol,
          );
        } catch {
          // Style may omit `building` source-layer.
        }
      } else {
        map.setLayoutProperty(
          BUILDINGS_3D_LAYER_ID,
          'visibility',
          activeLayers.buildings3D ? 'visible' : 'none',
        );
      }
    }
  };

  // Initialize MapLibre GL JS once when WebGL is supported
  useEffect(() => {
    if (!webglAvailable || !containerRef.current || mapRef.current) return;

    const styleConfig = OPENFREEMAP_BASEMAP_STYLES[basemap];
    let map: maplibregl.Map;

    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleConfig.styleUrl,
        center: TN_EXPLORER_INITIAL_CAMERA.center,
        zoom: TN_EXPLORER_INITIAL_CAMERA.zoom,
        pitch: TN_EXPLORER_INITIAL_CAMERA.pitch,
        bearing: TN_EXPLORER_INITIAL_CAMERA.bearing,
        minZoom: TN_EXPLORER_INITIAL_CAMERA.minZoom,
        maxZoom: TN_EXPLORER_INITIAL_CAMERA.maxZoom,
        maxPitch: TN_EXPLORER_INITIAL_CAMERA.maxPitch,
        maxBounds: TN_EXPLORER_INITIAL_CAMERA.maxBounds,
        attributionControl: false,
      });
    } catch (err) {
      setMapError(err instanceof Error ? err.message : et.errors.initFailed);
      return;
    }

    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }),
      'top-right',
    );
    map.addControl(new maplibregl.FullscreenControl(), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');
    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution: TERRARIUM_DEM_SOURCE.attribution,
      }),
      'bottom-right',
    );

    const updateReadout = () => {
      const center = map.getCenter();
      setCamera({
        lat: Number(center.lat.toFixed(4)),
        lng: Number(center.lng.toFixed(4)),
        zoom: Number(map.getZoom().toFixed(2)),
        pitch: Math.round(map.getPitch()),
        bearing: Math.round(map.getBearing()),
      });
    };

    map.on('style.load', () => {
      setMapError(null);
      applyOverlaysAndTerrain(map);
      setMapReady(true);
    });

    map.on('moveend', updateReadout);

    map.on('error', (event: maplibregl.ErrorEvent) => {
      const message = String(event?.error?.message ?? '');
      if (/terrarium|elevation-tiles-prod/i.test(message)) {
        map.setTerrain(null);
        onTerrainFallback2D?.();
        setMapError(et.errors.terrainFallbackNotice);
      } else if (/style/i.test(message)) {
        setMapError(et.errors.tileLoadWarning);
      }
    });

    mapRef.current = map;
    currentStyleRef.current = basemap;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(containerRef.current);

    return () => {
      resizeObserver?.disconnect();
      districtMarkersRef.current.forEach((m) => m.remove());
      districtMarkersRef.current = [];
      infraMarkersRef.current.forEach((m) => m.remove());
      infraMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [webglAvailable]);

  // Switch basemap style cleanly while preserving custom overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentStyleRef.current === basemap) return;
    currentStyleRef.current = basemap;
    map.setStyle(OPENFREEMAP_BASEMAP_STYLES[basemap].styleUrl);
  }, [basemap]);

  // Sync terrain, exaggeration, hillshade, 3D buildings, rivers, and lakes toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    applyOverlaysAndTerrain(map);
  }, [
    mapReady,
    layers.terrain3D,
    layers.hillshade,
    layers.buildings3D,
    layers.riversWaterways,
    layers.lakesPonds,
    exaggeration,
  ]);

  // Sync district navigation anchor markers
  useEffect(() => {
    const map = mapRef.current;
    districtMarkersRef.current.forEach((m) => m.remove());
    districtMarkersRef.current = [];
    if (!map || !mapReady || !layers.districtAnchors) return;

    for (const d of districts) {
      if (!d.navAnchor) continue;
      const name = locale === 'ta' ? d.nameTa : d.nameEn;
      const el = buildMarkerElement('district', name);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectDistrict(d.code);
        map.flyTo({
          center: [d.navAnchor![0], d.navAnchor![1]],
          zoom: Math.max(map.getZoom(), 9.4),
          pitch: layersRef.current.terrain3D ? Math.max(map.getPitch(), 48) : 0,
          duration: 1100,
        });
      });

      const popup = new maplibregl.Popup({ offset: 12, closeButton: false }).setDOMContent(
        buildSafePopupContent(
          name,
          `${d.code} · ${d.urbanLocalBodiesCount + d.ruralLocalBodiesCount} ${et.marker.localBodiesShort}`,
          et.marker.approxAnchorNote,
        ),
      );

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([d.navAnchor[0], d.navAnchor[1]])
        .setPopup(popup)
        .addTo(map);
      districtMarkersRef.current.push(marker);
    }
  }, [mapReady, districts, layers.districtAnchors, locale, onSelectDistrict]);

  // Sync verified or explicitly gated demo infrastructure markers per category toggle
  useEffect(() => {
    const map = mapRef.current;
    infraMarkersRef.current.forEach((m) => m.remove());
    infraMarkersRef.current = [];
    if (!map || !mapReady) return;

    for (const item of infrastructureMarkers) {
      if (!isInfrastructureCategoryVisible(item.category, layers)) continue;
      const name = locale === 'ta' ? item.nameTa : item.nameEn;
      const el = buildMarkerElement(item.isSyntheticDemo ? 'infra_demo' : 'infra_verified', name);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectMarker(item.assetRef);
        map.flyTo({
          center: [item.lng, item.lat],
          zoom: Math.max(map.getZoom(), 12.2),
          pitch: layersRef.current.terrain3D ? 56 : 0,
          duration: 1000,
        });
      });

      const badgeText = item.isSyntheticDemo ? 'SYNTHETIC_DEMO' : item.dataSource;
      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setDOMContent(
        buildSafePopupContent(name, `${item.assetRef} · ${item.category}`, badgeText),
      );

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([item.lng, item.lat])
        .setPopup(popup)
        .addTo(map);
      infraMarkersRef.current.push(marker);
    }
  }, [
    mapReady,
    infrastructureMarkers,
    layers.reservoirsDams,
    layers.waterTreatmentPlants,
    layers.pumpingStations,
    layers.distributionInfrastructure,
    locale,
    onSelectMarker,
  ]);

  // Execute camera fly-to presets
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !cameraCommand) return;
    map.flyTo({
      center: [cameraCommand.center[0], cameraCommand.center[1]],
      zoom: cameraCommand.zoom,
      pitch: layersRef.current.terrain3D ? cameraCommand.pitch : 0,
      bearing: cameraCommand.bearing,
      duration: 1200,
      essential: true,
    });
  }, [mapReady, cameraCommand]);

  // Quick 2D / 3D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !pitchPreset) return;
    map.easeTo({
      pitch: pitchPreset.mode === '2d' ? 0 : 52,
      bearing: pitchPreset.mode === '2d' ? 0 : map.getBearing(),
      duration: 700,
    });
  }, [mapReady, pitchPreset]);

  if (!webglAvailable) {
    return (
      <div
        role="region"
        aria-label={et.mapAriaLabel}
        className="flex h-[480px] w-full flex-col items-center justify-center rounded-md border border-dashed border-border-default bg-surface-subtle p-6 text-center sm:h-[580px]"
      >
        <AlertTriangle className="h-8 w-8 text-status-warning-fg" aria-hidden="true" />
        <h3 className="mt-3 text-sm font-semibold text-civic-navy">{et.webglFallback.title}</h3>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-secondary">
          {et.webglFallback.body}
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-md border border-border-default bg-surface-card">
      <div
        ref={containerRef}
        role="application"
        aria-label={et.mapAriaLabel}
        className="h-[480px] w-full sm:h-[600px] lg:h-[660px]"
      />

      {mapError && (
        <div
          role="status"
          className="absolute left-3 top-3 max-w-sm rounded-sm border border-status-warning-fg/30 bg-surface-card/95 px-3 py-2 text-xs text-ink-primary shadow-sm backdrop-blur-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warning-fg" aria-hidden="true" />
            <span>{mapError}</span>
          </div>
        </div>
      )}

      {/* Subtle civic camera telemetry readout */}
      <div className="pointer-events-none absolute left-3 bottom-9 hidden items-center gap-3 rounded-sm border border-border-default/80 bg-surface-card/90 px-2.5 py-1 font-mono text-[11px] text-ink-secondary backdrop-blur-sm sm:flex tabular-nums">
        <Compass className="h-3.5 w-3.5 text-water-teal" aria-hidden="true" />
        <span>
          {camera.lat.toFixed(3)}°N, {camera.lng.toFixed(3)}°E
        </span>
        <span aria-hidden="true">·</span>
        <span>Z {camera.zoom.toFixed(1)}</span>
        <span aria-hidden="true">·</span>
        <span>
          {et.camera.pitch} {camera.pitch}°
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {et.camera.bearing} {camera.bearing}°
        </span>
      </div>
    </div>
  );
}

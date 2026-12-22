import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  TN_COORD_BOUNDS,
  type InfrastructureMapFeatureDto,
} from '../../../shared/infrastructure-intelligence.ts';
import type { Messages } from '../../i18n/index.ts';
import { buildCategoryMarkerSvg, CONDITION_COLORS } from './constants.ts';

export interface InfrastructureMapPanelProps {
  features: readonly InfrastructureMapFeatureDto[];
  locale: SupportedLocale;
  visible?: boolean;
  t: Messages;
  onSelectAssetRef: (assetRef: string) => void;
}

/**
 * Security helper: build Leaflet tooltip DOM node exclusively via textContent.
 * Prevents XSS from DB-sourced strings.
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

function createMarkerIcon(svgMarkup: string, size: number, ariaLabel: string): L.DivIcon {
  const half = size / 2;
  return L.divIcon({
    className: 'neerguard-infra-marker',
    html: `<span role="img" aria-label="${ariaLabel.replace(/"/g, '&quot;')}" style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">${svgMarkup}</span>`,
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

export function InfrastructureMapPanel({
  features,
  locale,
  visible = true,
  t,
  onSelectAssetRef,
}: InfrastructureMapPanelProps) {
  const it = t.infrastructureIntelligence;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectAssetRef);
  onSelectRef.current = onSelectAssetRef;

  const [tileError, setTileError] = useState(false);

  const mappedFeatures = features.filter(
    (f) => f.coordinateStatus === 'MAPPED' && f.lat !== null && f.lng !== null,
  );
  const unmappedCount = features.length - mappedFeatures.length;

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

    tileLayer.on('tileerror', () => setTileError(true));
    tileLayer.on('tileload', () => setTileError(false));
    tileLayer.addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const tnBounds = L.latLngBounds(
      [TN_COORD_BOUNDS.minLat, TN_COORD_BOUNDS.minLng],
      [TN_COORD_BOUNDS.maxLat, TN_COORD_BOUNDS.maxLng],
    );

    if (el.clientWidth > 0 && el.clientHeight > 0) {
      map.fitBounds(tnBounds, { padding: [24, 24] });
    }

    const timer = setTimeout(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        map.invalidateSize({ animate: false, pan: false });
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!visible || !mapRef.current || !containerRef.current) return;
    const el = containerRef.current;
    const map = mapRef.current;
    const timer = setTimeout(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        map.invalidateSize({ animate: false, pan: false });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    const coords: [number, number][] = [];

    for (const feat of mappedFeatures) {
      if (feat.lat === null || feat.lng === null) continue;
      coords.push([feat.lat, feat.lng]);

      const name = locale === 'ta' ? feat.nameTa : feat.nameEn;
      const color = CONDITION_COLORS[feat.conditionStatus];
      const isSynthetic = feat.dataSource === 'SYNTHETIC_DEMO';
      const svg = buildCategoryMarkerSvg(feat.category, color, isSynthetic);
      const size = feat.category === 'RESERVOIR' ? 24 : 22;
      const icon = createMarkerIcon(svg, size, `${feat.assetRef} ${name}`);

      const marker = L.marker([feat.lat, feat.lng], { icon });
      const lines = [
        `${it.categories[feat.category]} · ${it.conditions[feat.conditionStatus]}`,
        `${locale === 'ta' ? feat.districtNameTa : feat.districtNameEn} · ${it.dataSources[feat.dataSource]}`,
      ];
      if (feat.capacityValue !== null && feat.capacityUnit) {
        lines.push(`${feat.capacityValue} ${feat.capacityUnit}`);
      }
      if (feat.linkedComplaintCount > 0 || feat.linkedLeakageCount > 0) {
        lines.push(
          `Complaints: ${feat.linkedComplaintCount} · Leakage: ${feat.linkedLeakageCount}`,
        );
      }

      marker.bindTooltip(buildSafeTooltipNode(`${feat.assetRef} — ${name}`, lines));
      marker.on('click', () => onSelectRef.current(feat.assetRef));
      marker.addTo(group);
    }

    if (coords.length > 0 && containerRef.current && containerRef.current.clientWidth > 0) {
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 12 });
    }
  }, [mappedFeatures, locale, it]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
      <div className="lg:col-span-3 space-y-2">
        <div className="relative h-[500px] w-full overflow-hidden rounded-md border border-border-default bg-surface-subtle">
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
            aria-label={it.tabs.map}
          />
        </div>
        <p className="text-[11px] text-ink-muted">{it.map.disclaimer}</p>
        {unmappedCount > 0 ? (
          <p className="text-[11px] text-status-warning-fg">
            {it.map.unmappedNote} ({unmappedCount})
          </p>
        ) : null}
      </div>

      <aside className="rounded-md border border-border-default bg-surface-card p-4 space-y-4 text-xs">
        <h3 className="text-sm font-semibold text-civic-navy">{it.map.legendTitle}</h3>

        <div className="space-y-2">
          <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Categories
          </div>
          <ul className="space-y-1.5">
            {INFRASTRUCTURE_CATEGORIES.map((cat) => (
              <li key={cat} className="flex items-center gap-2 text-ink-secondary">
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-civic-navy text-white"
                  aria-hidden="true"
                >
                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                    {cat === 'RESERVOIR' ? (
                      <path
                        d="M3 11c2-2.5 4.5-2.5 7 0s5 2.5 7 0"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    ) : cat === 'TREATMENT_PLANT' ? (
                      <path d="M10 3l5 8a5 5 0 01-10 0l5-8z" fill="currentColor" />
                    ) : cat === 'STORAGE_TANK' ? (
                      <rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" />
                    ) : cat === 'PUMPING_STATION' ? (
                      <polygon points="10,2 18,10 10,18 2,10" fill="currentColor" />
                    ) : cat === 'PIPELINE' ? (
                      <line x1="2" y1="10" x2="18" y2="10" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                    ) : cat === 'SUPPLY_CONNECTION' ? (
                      <>
                        <line x1="4" y1="10" x2="16" y2="10" stroke="currentColor" strokeWidth="2.5" />
                        <line x1="10" y1="4" x2="10" y2="16" stroke="currentColor" strokeWidth="2.5" />
                      </>
                    ) : cat === 'MONITORING_STATION' ? (
                      <polygon points="10,3 17,16 3,16" fill="currentColor" />
                    ) : (
                      <>
                        <rect x="4" y="5" width="4.5" height="10" fill="currentColor" />
                        <rect x="11.5" y="5" width="4.5" height="10" fill="currentColor" />
                      </>
                    )}
                  </svg>
                </span>
                <span>{it.categories[cat]}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 border-t border-border-subtle pt-3">
          <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Health Condition
          </div>
          <ul className="space-y-1.5">
            {INFRASTRUCTURE_HEALTH_STATUSES.map((status) => (
              <li key={status} className="flex items-center gap-2 text-ink-secondary">
                <span
                  className="h-3 w-3 shrink-0 rounded-sm border border-white shadow-sm"
                  style={{ backgroundColor: CONDITION_COLORS[status] }}
                  aria-hidden="true"
                />
                <span>{it.conditions[status]}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-border-subtle pt-3 text-[11px] text-ink-muted space-y-1">
          <div>
            Mapped: <strong className="text-ink-primary tabular-nums">{mappedFeatures.length}</strong>
          </div>
          <div>
            Unmapped: <strong className="text-ink-primary tabular-nums">{unmappedCount}</strong>
          </div>
          <div className="pt-1">Dashed marker ring = SYNTHETIC_DEMO schematic location.</div>
        </div>
      </aside>
    </div>
  );
}

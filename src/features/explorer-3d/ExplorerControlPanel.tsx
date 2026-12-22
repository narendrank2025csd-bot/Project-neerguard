import { useMemo, useState } from 'react';
import {
  Building2,
  Droplets,
  Layers,
  MapPin,
  Mountain,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  CITIZEN_GIS_LAYERS,
  EXPLORER_BASEMAP_IDS,
  OPENFREEMAP_BASEMAP_STYLES,
  TERRARIUM_DEM_SOURCE,
  TN_EXPLORER_CAMERA_PRESETS,
  type CitizenGisLayerGroup,
  type CitizenGisLayerId,
  type ExplorerBasemapId,
  type ExplorerCameraPreset,
  type PublicExplorerDistrictSummaryDto,
  type PublicExplorerMarkerDto,
} from '../../../shared/gis-explorer.ts';
import { Button } from '../../components/ui/Button.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { ExplorerLayerState } from './useExplorer3D.ts';

export interface ExplorerControlPanelProps {
  basemap: ExplorerBasemapId;
  onBasemapChange: (id: ExplorerBasemapId) => void;
  layers: ExplorerLayerState;
  onToggleLayer: (key: keyof ExplorerLayerState) => void;
  exaggeration: number;
  onExaggerationChange: (value: number) => void;
  districts: readonly PublicExplorerDistrictSummaryDto[];
  infrastructureMarkers: readonly PublicExplorerMarkerDto[];
  selectedDistrictCode: string | null;
  onSelectPreset: (preset: ExplorerCameraPreset) => void;
  onSelectDistrict: (district: PublicExplorerDistrictSummaryDto) => void;
  onResetView: () => void;
  onPitchMode: (mode: '2d' | '3d') => void;
  locale: SupportedLocale;
  t: Messages;
}

function mapLayerIdToStateKey(id: CitizenGisLayerId): keyof ExplorerLayerState | null {
  switch (id) {
    case 'district_boundaries':
      return 'districtAnchors';
    case 'rivers_waterways':
      return 'riversWaterways';
    case 'lakes_ponds':
      return 'lakesPonds';
    case 'reservoirs_dams':
      return 'reservoirsDams';
    case 'water_treatment_plants':
      return 'waterTreatmentPlants';
    case 'pumping_stations':
      return 'pumpingStations';
    case 'distribution_infrastructure':
      return 'distributionInfrastructure';
    default:
      return null;
  }
}

export function ExplorerControlPanel({
  basemap,
  onBasemapChange,
  layers,
  onToggleLayer,
  exaggeration,
  onExaggerationChange,
  districts,
  infrastructureMarkers,
  selectedDistrictCode,
  onSelectPreset,
  onSelectDistrict,
  onResetView,
  onPitchMode,
  locale,
  t,
}: ExplorerControlPanelProps) {
  const et = t.portal.explorer3d;
  const [districtQuery, setDistrictQuery] = useState('');

  const categoryCounts = useMemo(() => {
    const counts = {
      reservoirs_dams: 0,
      water_treatment_plants: 0,
      pumping_stations: 0,
      distribution_infrastructure: 0,
    };
    for (const m of infrastructureMarkers) {
      if (m.category === 'RESERVOIR') counts.reservoirs_dams += 1;
      else if (m.category === 'TREATMENT_PLANT') counts.water_treatment_plants += 1;
      else if (m.category === 'PUMPING_STATION') counts.pumping_stations += 1;
      else counts.distribution_infrastructure += 1;
    }
    return counts;
  }, [infrastructureMarkers]);

  const filteredDistricts = useMemo(() => {
    const q = districtQuery.trim().toLowerCase();
    if (!q) return districts;
    return districts.filter(
      (d) =>
        d.nameEn.toLowerCase().includes(q) ||
        d.nameTa.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q),
    );
  }, [districts, districtQuery]);

  const layerGroups: CitizenGisLayerGroup[] = [
    'ADMINISTRATIVE',
    'HYDROLOGY',
    'INFRASTRUCTURE',
    'CITIZEN',
  ];

  return (
    <aside
      aria-label={et.controlsAriaLabel}
      className="flex flex-col divide-y divide-border-subtle rounded-md border border-border-default bg-surface-card"
    >
      {/* Basemap & Camera Controls */}
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-civic-navy">
            {et.controls.basemapTitle}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetView}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {et.camera.reset}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {EXPLORER_BASEMAP_IDS.map((id) => {
            const cfg = OPENFREEMAP_BASEMAP_STYLES[id];
            const active = basemap === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onBasemapChange(id)}
                aria-pressed={active}
                className={`rounded-sm border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'border-water-teal bg-water-teal-soft font-semibold text-civic-navy'
                    : 'border-border-default bg-surface-card text-ink-secondary hover:border-civic-slate'
                }`}
              >
                {locale === 'ta' ? cfg.labelTa : cfg.labelEn}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={() => onPitchMode('2d')}>
            {et.camera.view2D}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onPitchMode('3d')}>
            {et.camera.view3D}
          </Button>
        </div>

        {/* 3D Terrain & Buildings Controls */}
        <div className="space-y-2 border-t border-border-subtle pt-3">
          <label className="flex items-center gap-2 text-xs text-civic-navy cursor-pointer">
            <input
              type="checkbox"
              checked={layers.terrain3D}
              onChange={() => onToggleLayer('terrain3D')}
              className="h-3.5 w-3.5 accent-water-teal"
            />
            <Mountain className="h-3.5 w-3.5 text-water-teal shrink-0" aria-hidden="true" />
            <span>{et.layers.terrain3D}</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-civic-navy cursor-pointer">
            <input
              type="checkbox"
              checked={layers.hillshade}
              onChange={() => onToggleLayer('hillshade')}
              className="h-3.5 w-3.5 accent-water-teal"
            />
            <Layers className="h-3.5 w-3.5 text-water-teal shrink-0" aria-hidden="true" />
            <span>{et.layers.hillshade}</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-civic-navy cursor-pointer">
            <input
              type="checkbox"
              checked={layers.buildings3D}
              onChange={() => onToggleLayer('buildings3D')}
              className="h-3.5 w-3.5 accent-water-teal"
            />
            <Building2 className="h-3.5 w-3.5 text-water-teal shrink-0" aria-hidden="true" />
            <span>{et.layers.buildings3D}</span>
          </label>

          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-[11px] text-ink-secondary">
              <label htmlFor="neerguard-terrain-exaggeration">{et.controls.exaggeration}</label>
              <span className="font-mono font-semibold text-civic-navy tabular-nums">
                {exaggeration.toFixed(1)}×
              </span>
            </div>
            <input
              id="neerguard-terrain-exaggeration"
              type="range"
              min={TERRARIUM_DEM_SOURCE.minExaggeration}
              max={TERRARIUM_DEM_SOURCE.maxExaggeration}
              step={0.1}
              value={exaggeration}
              disabled={!layers.terrain3D}
              onChange={(e) => onExaggerationChange(Number(e.target.value))}
              className="w-full accent-water-teal disabled:opacity-40"
            />
          </div>
        </div>
      </div>

      {/* 14-Layer Citizen GIS Architecture */}
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-civic-navy">
            {et.controls.layersTitle}
          </h2>
          <span className="font-mono text-[10px] text-ink-muted tabular-nums">
            {CITIZEN_GIS_LAYERS.length}
          </span>
        </div>

        <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
          {layerGroups.map((group) => {
            const items = CITIZEN_GIS_LAYERS.filter((l) => l.group === group);
            return (
              <div key={group} className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  {et.layerGroups[group]}
                </p>
                <ul className="space-y-1">
                  {items.map((def) => {
                    const stateKey = mapLayerIdToStateKey(def.id);
                    const count =
                      def.id in categoryCounts
                        ? categoryCounts[def.id as keyof typeof categoryCounts]
                        : null;
                    const isLiveOsm = def.defaultAvailability === 'LIVE_OPEN_BASEMAP';
                    const isDistrictAnchors = def.id === 'district_boundaries';
                    const isToggleable =
                      isLiveOsm ||
                      isDistrictAnchors ||
                      (stateKey !== null && count !== null && count > 0);
                    const checked = stateKey !== null && isToggleable ? layers[stateKey] : false;

                    const badgeText = isLiveOsm
                      ? et.layerStatuses.liveOsm
                      : isDistrictAnchors
                        ? et.layerStatuses.anchorsOnly
                        : count !== null && count > 0
                          ? String(count)
                          : et.layerStatuses.pending;

                    return (
                      <li key={def.id}>
                        <label
                          className={`flex items-start gap-2 rounded-sm border px-2 py-1.5 text-[11px] ${
                            isToggleable
                              ? checked
                                ? 'cursor-pointer border-water-teal/40 bg-water-teal-soft/45 text-civic-navy'
                                : 'cursor-pointer border-border-subtle bg-surface-card text-ink-secondary hover:bg-surface-hover'
                              : 'cursor-not-allowed border-border-subtle bg-surface-subtle/70 text-ink-muted'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!isToggleable}
                            onChange={() => {
                              if (stateKey && isToggleable) onToggleLayer(stateKey);
                            }}
                            className="mt-0.5 h-3 w-3 shrink-0 accent-water-teal"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate font-medium">
                                {locale === 'ta' ? def.labelTa : def.labelEn}
                              </span>
                              <span
                                className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[9px] font-semibold whitespace-nowrap ${
                                  isLiveOsm
                                    ? 'bg-status-success-bg text-status-success-fg'
                                    : count !== null && count > 0
                                      ? 'bg-water-teal-soft text-water-teal'
                                      : 'bg-surface-card text-ink-muted border border-border-subtle'
                                }`}
                              >
                                {badgeText}
                              </span>
                            </div>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="flex items-start gap-1.5 text-[10px] leading-snug text-ink-muted">
          <Droplets className="mt-0.5 h-3 w-3 shrink-0 text-water-teal" aria-hidden="true" />
          <span>{et.layerStatuses.footerNote}</span>
        </p>
      </div>

      {/* Camera Fly-To Presets */}
      <div className="space-y-2.5 p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-civic-navy">
          {et.controls.presetsTitle}
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {TN_EXPLORER_CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className="rounded-sm border border-border-default bg-surface-subtle px-2 py-1 text-[11px] font-medium text-civic-navy transition-colors hover:border-water-teal hover:bg-water-teal-soft cursor-pointer"
            >
              {locale === 'ta' ? preset.labelTa : preset.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Searchable 38-District Jump List */}
      <div className="space-y-2.5 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-civic-navy">
            {et.controls.districtsTitle}
          </h2>
          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
            {filteredDistricts.length} / {districts.length}
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={districtQuery}
            onChange={(e) => setDistrictQuery(e.target.value)}
            placeholder={et.controls.districtSearchPlaceholder}
            aria-label={et.controls.districtSearchPlaceholder}
            className="w-full rounded-sm border border-border-default bg-surface-card py-2 pl-8 pr-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-water-teal focus:outline-none focus:ring-1 focus:ring-water-teal"
          />
        </div>

        <ul className="max-h-52 divide-y divide-border-subtle overflow-y-auto rounded-sm border border-border-subtle">
          {filteredDistricts.length === 0 ? (
            <li className="px-3 py-3 text-xs text-ink-muted">{et.controls.noDistrictMatch}</li>
          ) : (
            filteredDistricts.map((d) => {
              const active = selectedDistrictCode === d.code;
              const name = locale === 'ta' ? d.nameTa : d.nameEn;
              return (
                <li key={d.code}>
                  <button
                    type="button"
                    onClick={() => onSelectDistrict(d)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-water-teal-soft font-semibold text-civic-navy'
                        : 'bg-surface-card text-ink-secondary hover:bg-surface-hover'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-civic-navy">
                        <MapPin className="h-3 w-3 shrink-0 text-water-teal" aria-hidden="true" />
                        <span className="truncate">{name}</span>
                      </p>
                      <p className="font-mono text-[10px] text-ink-muted">
                        {d.code} · {d.urbanLocalBodiesCount}U / {d.ruralLocalBodiesCount}R
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-ink-muted">
                      {et.controls.boundaryPendingShort}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </aside>
  );
}

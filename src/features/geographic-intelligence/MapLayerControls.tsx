import { Layers } from 'lucide-react';
import {
  GIS_WATER_OVERLAY_METRICS,
  type GisWaterOverlayMetric,
} from '../../../shared/geographic-intelligence.ts';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { GeographicLayerVisibility } from './useGeographicIntelligence.ts';

export interface MapLayerControlsProps {
  layers: GeographicLayerVisibility;
  overlayMetric: GisWaterOverlayMetric;
  canReadLeakage: boolean;
  canReadWaterBalance: boolean;
  counts?: {
    districts: number;
    zones: number;
    pipelines: number;
    assets: number;
    meters: number;
    hotspots: number;
  };
  t: Messages;
  onToggleLayer: (key: keyof GeographicLayerVisibility) => void;
  onChangeOverlayMetric: (metric: GisWaterOverlayMetric) => void;
}

export function MapLayerControls({
  layers,
  overlayMetric,
  canReadLeakage,
  canReadWaterBalance,
  counts,
  t,
  onToggleLayer,
  onChangeOverlayMetric,
}: MapLayerControlsProps) {
  const gt = t.geographicIntelligence;

  const layerItems: {
    key: keyof GeographicLayerVisibility;
    label: string;
    count?: number;
    swatchClass: string;
    disabled?: boolean;
  }[] = [
    {
      key: 'districts',
      label: gt.layers.districts,
      count: counts?.districts,
      swatchClass: 'bg-civic-navy',
    },
    {
      key: 'zones',
      label: gt.layers.zones,
      count: counts?.zones,
      swatchClass: 'bg-sky-600/70',
    },
    {
      key: 'waterOverlay',
      label: gt.layers.waterOverlay,
      swatchClass: 'bg-teal-600',
      disabled: !canReadWaterBalance,
    },
    {
      key: 'pipelines',
      label: gt.layers.pipelines,
      count: counts?.pipelines,
      swatchClass: 'bg-slate-600',
    },
    {
      key: 'assets',
      label: gt.layers.assets,
      count: counts?.assets,
      swatchClass: 'bg-indigo-600',
    },
    {
      key: 'meters',
      label: gt.layers.meters,
      count: counts?.meters,
      swatchClass: 'bg-emerald-600',
    },
    {
      key: 'hotspots',
      label: gt.layers.hotspots,
      count: counts?.hotspots,
      swatchClass: 'bg-red-600',
      disabled: !canReadLeakage,
    },
  ];

  return (
    <Card>
      <CardHeader className="py-3">
        <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-wide text-ink-secondary">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{gt.layers.title}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        <fieldset className="space-y-2">
          <legend className="sr-only">{gt.layers.title}</legend>
          {layerItems.map((item) => (
            <label
              key={item.key}
              className={`flex items-center justify-between gap-2 text-xs ${
                item.disabled
                  ? 'cursor-not-allowed opacity-50'
                  : 'cursor-pointer text-ink-primary'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={!item.disabled && layers[item.key]}
                  disabled={item.disabled}
                  onChange={() => onToggleLayer(item.key)}
                  className="h-3.5 w-3.5 rounded-sm border-border-default accent-civic-navy"
                />
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-sm ${item.swatchClass}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' ? (
                <span className="tabular-nums text-ink-muted">{item.count}</span>
              ) : null}
            </label>
          ))}
        </fieldset>

        {canReadWaterBalance ? (
          <div className="border-t border-border-subtle pt-3">
            <label
              htmlFor="gis-overlay-metric"
              className="block text-[11px] font-medium text-ink-secondary"
            >
              {gt.overlayMetrics.label}
            </label>
            <select
              id="gis-overlay-metric"
              value={overlayMetric}
              onChange={(e) => onChangeOverlayMetric(e.target.value as GisWaterOverlayMetric)}
              className="mt-1.5 w-full rounded-sm border border-border-default bg-surface-card px-2 py-1.5 text-xs text-ink-primary focus:border-civic-navy focus:outline-none"
            >
              {GIS_WATER_OVERLAY_METRICS.map((metric) => (
                <option key={metric} value={metric}>
                  {gt.overlayMetrics[metric]}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="space-y-1.5 border-t border-border-subtle pt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-secondary">
            {gt.legend.title}
          </div>
          <ul className="space-y-1 text-[11px] text-ink-muted">
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-red-200" />
              <span>{gt.legend.confirmedLeak}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-amber-200" />
              <span>{gt.legend.suspectedLeak}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rotate-45 border border-purple-800 bg-purple-500" />
              <span>{gt.legend.contestedConflict}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-sky-700 bg-sky-100" />
              <span>{gt.legend.schematicBoundary}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-dashed border-slate-600 bg-white" />
              <span>{gt.legend.zoneCentroidAnchor}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-600" />
              <span>{gt.legend.derivedBalance}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-orange-500" />
              <span>{gt.legend.modelEstimate}</span>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

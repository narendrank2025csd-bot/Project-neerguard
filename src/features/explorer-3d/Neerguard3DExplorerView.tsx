import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  TN_EXPLORER_CAMERA_PRESETS,
  TN_EXPLORER_INITIAL_CAMERA,
  type ExplorerCameraPreset,
  type GisResourceAvailability,
  type PublicExplorerDistrictSummaryDto,
} from '../../../shared/gis-explorer.ts';
import { Button } from '../../components/ui/Button.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import { ExplorerControlPanel } from './ExplorerControlPanel.tsx';
import { ExplorerFeaturePanel } from './ExplorerFeaturePanel.tsx';
import { HierarchyBreadcrumbBar } from './HierarchyBreadcrumbBar.tsx';
import { MapLibre3DCanvas } from './MapLibre3DCanvas.tsx';
import { useExplorer3D } from './useExplorer3D.ts';

export interface Neerguard3DExplorerViewProps {
  locale: SupportedLocale;
  t: Messages;
  initialDistrictCode?: string | null;
  onOpenReport?: () => void;
  onOpenDistrictProfile?: (districtCode: string) => void;
}

function statusClassName(status: GisResourceAvailability): string {
  switch (status) {
    case 'VERIFIED_LIVE':
      return 'border-status-success-fg/30 bg-status-success-bg text-status-success-fg';
    case 'PENDING_LIVE_VERIFICATION':
      return 'border-status-warning-fg/30 bg-status-warning-bg text-status-warning-fg';
    case 'RESTRICTED_MANUAL':
      return 'border-civic-slate/30 bg-surface-subtle text-civic-navy';
    case 'UNAVAILABLE_LICENSE_REVIEW':
    default:
      return 'border-border-default bg-surface-subtle text-ink-muted';
  }
}

export function Neerguard3DExplorerView({
  locale,
  t,
  initialDistrictCode,
  onOpenReport,
  onOpenDistrictProfile,
}: Neerguard3DExplorerViewProps) {
  const et = t.portal.explorer3d;
  const explorer = useExplorer3D();
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [pitchPreset, setPitchPreset] = useState<{ mode: '2d' | '3d'; id: number } | null>(null);

  const data = explorer.data;

  // Support jumping directly to a district when coming from Water Info Profile
  useEffect(() => {
    if (!initialDistrictCode || !data) return;
    const target = data.districts.find(
      (d) => d.code.toUpperCase() === initialDistrictCode.toUpperCase(),
    );
    if (!target) return;
    explorer.setSelected({ kind: 'district', code: target.code });
    if (target.navAnchor) {
      explorer.flyTo({
        center: target.navAnchor,
        zoom: 9.8,
        pitch: 50,
        bearing: -10,
      });
    }
  }, [initialDistrictCode, data?.totalDistricts]);

  const selectedDistrict = useMemo(() => {
    const sel = explorer.selected;
    if (sel?.kind !== 'district' || !data) return null;
    return data.districts.find((d) => d.code === sel.code) ?? null;
  }, [explorer.selected, data]);

  const selectedMarker = useMemo(() => {
    const sel = explorer.selected;
    if (sel?.kind !== 'marker' || !data) return null;
    return data.infrastructureMarkers.find((m) => m.assetRef === sel.assetRef) ?? null;
  }, [explorer.selected, data]);

  const selectedPreset = useMemo(() => {
    const sel = explorer.selected;
    if (sel?.kind !== 'preset') return null;
    return TN_EXPLORER_CAMERA_PRESETS.find((p) => p.id === sel.id) ?? null;
  }, [explorer.selected]);

  const handleSelectPreset = useCallback(
    (preset: ExplorerCameraPreset) => {
      explorer.setSelected({ kind: 'preset', id: preset.id });
      explorer.flyTo({
        center: preset.center,
        zoom: preset.zoom,
        pitch: preset.pitch,
        bearing: preset.bearing,
      });
    },
    [explorer],
  );

  const handleSelectDistrict = useCallback(
    (district: PublicExplorerDistrictSummaryDto) => {
      explorer.setSelected({ kind: 'district', code: district.code });
      if (district.navAnchor) {
        explorer.flyTo({
          center: district.navAnchor,
          zoom: 9.8,
          pitch: 50,
          bearing: -10,
        });
      }
    },
    [explorer],
  );

  const handleSelectDistrictOrReset = useCallback(
    (district: PublicExplorerDistrictSummaryDto | null) => {
      if (!district) {
        explorer.setSelected(null);
        explorer.flyTo({
          center: TN_EXPLORER_INITIAL_CAMERA.center,
          zoom: TN_EXPLORER_INITIAL_CAMERA.zoom,
          pitch: TN_EXPLORER_INITIAL_CAMERA.pitch,
          bearing: TN_EXPLORER_INITIAL_CAMERA.bearing,
        });
        return;
      }
      handleSelectDistrict(district);
    },
    [explorer, handleSelectDistrict],
  );

  const handleSelectDistrictCode = useCallback(
    (code: string) => {
      explorer.setSelected({ kind: 'district', code });
    },
    [explorer],
  );

  const handleSelectMarkerRef = useCallback(
    (assetRef: string) => {
      explorer.setSelected({ kind: 'marker', assetRef });
    },
    [explorer],
  );

  const handleResetView = useCallback(() => {
    explorer.setSelected(null);
    explorer.flyTo({
      center: TN_EXPLORER_INITIAL_CAMERA.center,
      zoom: TN_EXPLORER_INITIAL_CAMERA.zoom,
      pitch: TN_EXPLORER_INITIAL_CAMERA.pitch,
      bearing: TN_EXPLORER_INITIAL_CAMERA.bearing,
    });
  }, [explorer]);

  const handlePitchMode = useCallback((mode: '2d' | '3d') => {
    setPitchPreset({ mode, id: Date.now() + Math.random() });
  }, []);

  if (explorer.error && !data) {
    return (
      <ErrorState
        title={et.errors.loadTitle}
        description={explorer.error}
        retryLabel={t.states.retry}
        onRetry={() => void explorer.refresh()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="flex flex-col gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-water-teal">{et.kicker}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-civic-navy sm:text-3xl">
            {et.title}
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">{et.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void explorer.refresh()}
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {et.actions.refresh}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setInventoryOpen((prev) => !prev)}
            leadingIcon={<Database className="h-3.5 w-3.5" aria-hidden="true" />}
            trailingIcon={
              inventoryOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
          >
            {et.actions.toggleSources}
          </Button>
        </div>
      </section>

      {/* Honest Data Availability Notice */}
      {data && (
        <div
          className={`flex items-start gap-2.5 rounded-md border px-4 py-3 text-xs leading-relaxed ${
            data.syntheticMarkersIncluded
              ? 'border-provenance-border bg-provenance-bg text-provenance-ink'
              : 'border-border-default bg-surface-subtle text-ink-secondary'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              <strong className="font-semibold">
                {data.notice.code === 'DEMO_MARKERS_INCLUDED'
                  ? et.notices.demoTitle
                  : data.notice.code === 'LIVE_VERIFIED_PLUS_OPEN_BASEMAP'
                    ? et.notices.liveTitle
                    : et.notices.openBasemapOnlyTitle}
                :
              </strong>{' '}
              {data.notice.code === 'DEMO_MARKERS_INCLUDED'
                ? et.notices.demoBody
                : data.notice.code === 'LIVE_VERIFIED_PLUS_OPEN_BASEMAP'
                  ? et.notices.liveBody
                  : et.notices.openBasemapOnlyBody}
            </p>
            <p className="text-[11px] opacity-90">
              {locale === 'ta' ? data.notice.boundaryDisclaimerTa : data.notice.boundaryDisclaimerEn}
            </p>
          </div>
        </div>
      )}

      {/* Hierarchical Geographic Navigation: TN -> District -> Taluk -> Local Body -> Ward -> Locality */}
      {data && (
        <HierarchyBreadcrumbBar
          districts={data.districts}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={handleSelectDistrictOrReset}
          onOpenDistrictProfile={onOpenDistrictProfile}
          locale={locale}
          t={t}
        />
      )}

      {/* Expandable GIS Data Source Inventory */}
      {inventoryOpen && data && (
        <section
          aria-label={et.inventory.title}
          className="overflow-hidden rounded-md border border-border-default bg-surface-card"
        >
          <div className="border-b border-border-subtle px-4 py-3">
            <h2 className="text-sm font-semibold text-civic-navy">{et.inventory.title}</h2>
            <p className="text-xs text-ink-muted">{et.inventory.subtitle}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-subtle text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2.5">{et.inventory.colLayer}</th>
                  <th className="px-4 py-2.5">{et.inventory.colSource}</th>
                  <th className="px-4 py-2.5">{et.inventory.colStatus}</th>
                  <th className="px-4 py-2.5">{et.inventory.colNotes}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.layerStatuses.map((layer) => (
                  <tr key={layer.layerId}>
                    <td className="px-4 py-2.5 font-medium text-civic-navy">
                      {locale === 'ta' ? layer.nameTa : layer.nameEn}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      <a
                        href={layer.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-water-teal hover:underline"
                      >
                        {layer.sourceOrg}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded-sm border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${statusClassName(layer.status)}`}
                      >
                        {et.resourceStatuses[layer.status]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-muted">
                      {locale === 'ta' ? layer.notesTa : layer.notesEn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Main 3D Map + 14-Layer Control Panel */}
      {explorer.loading && !data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Skeleton className="h-[520px] w-full lg:col-span-8" />
          <Skeleton className="h-[520px] w-full lg:col-span-4" />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8 xl:col-span-9">
            <MapLibre3DCanvas
              basemap={explorer.basemap}
              layers={explorer.layers}
              exaggeration={explorer.exaggeration}
              districts={data?.districts ?? []}
              infrastructureMarkers={data?.infrastructureMarkers ?? []}
              cameraCommand={explorer.cameraCommand}
              pitchPreset={pitchPreset}
              locale={locale}
              t={t}
              onSelectDistrict={handleSelectDistrictCode}
              onSelectMarker={handleSelectMarkerRef}
              onTerrainFallback2D={explorer.disableTerrain3D}
            />

            <ExplorerFeaturePanel
              district={selectedDistrict}
              marker={selectedMarker}
              preset={selectedPreset}
              locale={locale}
              t={t}
              onClose={() => explorer.setSelected(null)}
              onReportIssue={onOpenReport}
              onOpenDistrictProfile={onOpenDistrictProfile}
            />

            {/* Attribution Bar */}
            {data && (
              <p className="text-[11px] leading-relaxed text-ink-muted">
                <strong className="font-semibold text-ink-secondary">
                  {et.attributionLabel}:
                </strong>{' '}
                {data.requiredAttributions.join(' · ')}
              </p>
            )}
          </div>

          <div className="lg:col-span-4 xl:col-span-3">
            <ExplorerControlPanel
              basemap={explorer.basemap}
              onBasemapChange={explorer.setBasemap}
              layers={explorer.layers}
              onToggleLayer={explorer.toggleLayer}
              exaggeration={explorer.exaggeration}
              onExaggerationChange={explorer.setExaggeration}
              districts={data?.districts ?? []}
              infrastructureMarkers={data?.infrastructureMarkers ?? []}
              selectedDistrictCode={selectedDistrict?.code ?? null}
              onSelectPreset={handleSelectPreset}
              onSelectDistrict={handleSelectDistrict}
              onResetView={handleResetView}
              onPitchMode={handlePitchMode}
              locale={locale}
              t={t}
            />
          </div>
        </div>
      )}
    </div>
  );
}

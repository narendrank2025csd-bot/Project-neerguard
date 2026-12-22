import { useCallback, useMemo, useState } from 'react';
import { Building2, Maximize2, RefreshCw } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { TN_BOUNDS } from '../../../shared/geographic-intelligence.ts';
import { resolveDefaultJurisdiction } from '../../../shared/jurisdiction.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { OperationalRouteId } from '../../app/route-config.ts';
import type { Messages } from '../../i18n/index.ts';
import { GeographicAssetDrawer } from './GeographicAssetDrawer.tsx';
import { GeographicDataQualityPanel } from './GeographicDataQualityPanel.tsx';
import { GeographicFilterBar } from './GeographicFilterBar.tsx';
import { LeafletMapCanvas } from './LeafletMapCanvas.tsx';
import { MapLayerControls } from './MapLayerControls.tsx';
import { UnmappedRecordsPanel } from './UnmappedRecordsPanel.tsx';
import {
  DEFAULT_GEOGRAPHIC_FILTERS,
  DEFAULT_LAYER_VISIBILITY,
  useGeographicIntelligence,
  type GeographicFilterState,
  type GeographicLayerVisibility,
  type SelectedGeoFeature,
} from './useGeographicIntelligence.ts';

export interface GeographicIntelligenceViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
}

export function GeographicIntelligenceView({
  profile,
  locale,
  t,
  onNavigate,
}: GeographicIntelligenceViewProps) {
  const gt = t.geographicIntelligence;
  const jurisdiction = useMemo(
    () =>
      resolveDefaultJurisdiction({
        authenticated: true,
        status: profile.status,
        role: profile.role,
        scope: profile.scope,
        requiredPermission: PERMISSIONS.GIS_READ,
      }),
    [profile.status, profile.role, profile.scope],
  );

  const defaultFilters = useMemo<GeographicFilterState>(() => {
    if (
      jurisdiction.status === 'RESOLVED' &&
      (jurisdiction.mode === 'ASSIGNED_DISTRICT' || jurisdiction.mode === 'ASSIGNED_ZONE')
    ) {
      return {
        ...DEFAULT_GEOGRAPHIC_FILTERS,
        districtId: jurisdiction.districtId ?? '',
        zoneId: jurisdiction.zoneId ?? '',
      };
    }
    return DEFAULT_GEOGRAPHIC_FILTERS;
  }, [jurisdiction]);

  const [tab, setTab] = useState<'map' | 'dataQuality' | 'unmapped'>('map');
  const [filters, setFilters] = useState<GeographicFilterState>(defaultFilters);
  const [layers, setLayers] = useState<GeographicLayerVisibility>(DEFAULT_LAYER_VISIBILITY);
  const [selectedFeature, setSelectedFeature] = useState<SelectedGeoFeature | null>(null);
  const [zoomTrigger, setZoomTrigger] = useState(0);

  const canReadLeakage = hasPermission(profile.role, PERMISSIONS.LEAKAGE_READ);
  const canReadWaterBalance = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_READ);

  const gi = useGeographicIntelligence(filters, { canReadLeakage, canReadWaterBalance });

  const updateFilters = useCallback((patch: Partial<GeographicFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleLayer = useCallback((key: keyof GeographicLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(defaultFilters);
    gi.clearBbox();
  }, [defaultFilters, gi]);

  const counts = gi.overview?.counts;

  return (
    <section aria-label={gt.title} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-civic-navy">{gt.title}</h1>
            {gi.overview ? (
              <Badge
                tone={gi.overview.spatialEngine.mode === 'POSTGIS' ? 'success' : 'warning'}
              >
                {gt.spatialEngine.label}: {gt.spatialEngine[gi.overview.spatialEngine.mode]}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">{gt.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate ? (
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<Building2 className="h-3.5 w-3.5" />}
              onClick={() => onNavigate('infrastructure_intelligence')}
            >
              {t.infrastructureIntelligence.actions.openModule}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<Maximize2 className="h-3.5 w-3.5" />}
            onClick={() => setZoomTrigger((n) => n + 1)}
          >
            {gt.actions.zoomToScope}
          </Button>
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={gi.refresh}
          >
            {gt.actions.refresh}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="rounded-sm border border-border-default bg-surface-subtle px-4 py-2 text-xs text-ink-secondary">
          {gt.banners.readOnly}
        </div>
        {gi.hasSyntheticData ? (
          <div className="rounded-sm border border-status-warning-border bg-status-warning-bg px-4 py-2 text-xs text-status-warning-fg">
            {gt.banners.synthetic}
          </div>
        ) : null}
        {gi.hasSchematicBoundaries ? (
          <div className="rounded-sm border border-status-info-border bg-status-info-bg px-4 py-2 text-xs text-status-info-fg">
            {gt.banners.schematic}
          </div>
        ) : null}
        {gi.overview?.spatialEngine.degraded ? (
          <div className="rounded-sm border border-status-warning-border bg-status-warning-bg px-4 py-2 text-xs text-status-warning-fg">
            {gt.banners.spatialDegraded}
          </div>
        ) : null}
        {gi.hotspots?.truncated ? (
          <div className="rounded-sm border border-status-warning-border bg-status-warning-bg px-4 py-2 text-xs text-status-warning-fg">
            {gt.banners.hotspotsTruncated}
          </div>
        ) : null}
        {jurisdiction.status === 'AMBIGUOUS' ? (
          <div className="rounded-sm border border-status-info-border bg-status-info-bg px-4 py-2 text-xs text-status-info-fg">
            {gt.banners.jurisdictionAmbiguous}
          </div>
        ) : null}
      </div>

      {counts ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {[
            { label: gt.kpis.districts, value: counts.districts },
            { label: gt.kpis.zones, value: counts.zones },
            { label: gt.kpis.pipelines, value: counts.pipelines },
            { label: gt.kpis.assets, value: counts.assets },
            { label: gt.kpis.meters, value: counts.meters },
            { label: gt.kpis.hotspots, value: counts.leakageHotspots },
            { label: gt.kpis.unmapped, value: counts.unmappedCount },
            { label: gt.kpis.qualityIssues, value: counts.qualityIssueCount },
          ].map((kpi) => (
            <Card key={kpi.label} padded className="p-3">
              <div className="truncate text-[10px] font-medium text-ink-muted">{kpi.label}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
                {kpi.value}
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-b border-border-default">
        <button
          type="button"
          onClick={() => setTab('map')}
          className={`border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'map'
              ? 'border-civic-navy text-civic-navy'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          {gt.tabs.map}
        </button>
        <button
          type="button"
          onClick={() => setTab('dataQuality')}
          className={`border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'dataQuality'
              ? 'border-civic-navy text-civic-navy'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          {gt.tabs.dataQuality}
          {counts ? ` (${counts.qualityIssueCount})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setTab('unmapped')}
          className={`border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'unmapped'
              ? 'border-civic-navy text-civic-navy'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          {gt.tabs.unmapped}
          {gi.unmappedRecords.length > 0 ? ` (${gi.unmappedRecords.length})` : ''}
        </button>
      </div>

      {gi.errorCode === 'DATABASE_NOT_CONFIGURED' ? (
        <EmptyState title={gt.dbUnavailable.title} description={gt.dbUnavailable.body} />
      ) : jurisdiction.status === 'MISSING' ? (
        <EmptyState title={gt.errors.loadTitle} description={gt.banners.jurisdictionMissing} />
      ) : gi.errorCode ? (
        <ErrorState
          title={gt.errors.loadTitle}
          description={gi.errorMessage ?? gt.errors.loadBody}
          onRetry={gi.refresh}
        />
      ) : gi.loading && !gi.overview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-[460px] w-full" />
        </div>
      ) : (
        <>
          {tab === 'dataQuality' && gi.dataQuality ? (
            <GeographicDataQualityPanel dataQuality={gi.dataQuality} t={t} />
          ) : null}
          {tab === 'unmapped' ? (
            <UnmappedRecordsPanel items={gi.unmappedRecords} locale={locale} t={t} />
          ) : null}
          <div className={tab === 'map' ? 'space-y-4' : 'hidden'}>
            <GeographicFilterBar
              filters={filters}
              districts={gi.districts?.items ?? []}
              zones={gi.zones?.items ?? []}
              locale={locale}
              bboxActive={gi.viewportBbox !== null}
              canReadLeakage={canReadLeakage}
              canReadWaterBalance={canReadWaterBalance}
              t={t}
              onChange={updateFilters}
              onReset={handleResetFilters}
              onClearBbox={gi.clearBbox}
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
              <div className="lg:col-span-3">
                <LeafletMapCanvas
                  defaultBounds={gi.overview?.defaultBounds ?? TN_BOUNDS}
                  districts={gi.districts?.items ?? []}
                  zones={gi.zones?.items ?? []}
                  pipelines={gi.infrastructure?.pipelines ?? []}
                  assets={gi.infrastructure?.assets ?? []}
                  meters={gi.infrastructure?.meters ?? []}
                  hotspots={gi.hotspots?.items ?? []}
                  waterOverlays={gi.waterOverlays?.items ?? []}
                  overlayMetric={filters.overlayMetric}
                  layers={layers}
                  locale={locale}
                  zoomTrigger={zoomTrigger}
                  visible={tab === 'map'}
                  t={t}
                  onSelectFeature={setSelectedFeature}
                  onBoundsChange={gi.setViewportBbox}
                />
              </div>

              <div className="lg:col-span-1">
                <MapLayerControls
                  layers={layers}
                  overlayMetric={filters.overlayMetric}
                  canReadLeakage={canReadLeakage}
                  canReadWaterBalance={canReadWaterBalance}
                  counts={
                    gi.overview
                      ? {
                          districts: gi.districts?.items.length ?? 0,
                          zones: gi.zones?.items.length ?? 0,
                          pipelines: gi.infrastructure?.pipelines.length ?? 0,
                          assets: gi.infrastructure?.assets.length ?? 0,
                          meters: gi.infrastructure?.meters.length ?? 0,
                          hotspots: gi.hotspots?.items.length ?? 0,
                        }
                      : undefined
                  }
                  t={t}
                  onToggleLayer={toggleLayer}
                  onChangeOverlayMetric={(metric) => updateFilters({ overlayMetric: metric })}
                />
              </div>
            </div>
          </div>
        </>
      )}

      <GeographicAssetDrawer
        selected={selectedFeature}
        locale={locale}
        t={t}
        onClose={() => setSelectedFeature(null)}
      />
    </section>
  );
}

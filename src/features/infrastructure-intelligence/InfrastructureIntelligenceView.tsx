import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Database,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  type InfrastructureAssetDto,
  type InfrastructureCategory,
  type InfrastructureDataSource,
  type InfrastructureHealthStatus,
} from '../../../shared/infrastructure-intelligence.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { OperationalRouteId } from '../../app/route-config.ts';
import type { Messages } from '../../i18n/index.ts';
import { AssetRegistrationModal } from './AssetRegistrationModal.tsx';
import {
  conditionBadgeTone,
  CONDITION_COLORS,
  dataSourceBadgeTone,
  formatInfraDate,
  operationalBadgeTone,
  publicationBadgeTone,
  TN_DISTRICT_OPTIONS,
  verificationBadgeTone,
} from './constants.ts';
import { DistrictDirectoryPanel } from './DistrictDirectoryPanel.tsx';
import { FacilitiesMonitoringPanel } from './FacilitiesMonitoringPanel.tsx';
import { InfrastructureAssetDrawer } from './InfrastructureAssetDrawer.tsx';
import { InfrastructureMapPanel } from './InfrastructureMapPanel.tsx';
import { PublicationPanel } from './PublicationPanel.tsx';
import { ReservoirIntelligencePanel } from './ReservoirIntelligencePanel.tsx';
import { VerificationQueuePanel } from './VerificationQueuePanel.tsx';
import {
  DEFAULT_INFRASTRUCTURE_FILTERS,
  useInfrastructureIntelligence,
  type InfrastructureFilterState,
} from './useInfrastructureIntelligence.ts';

type WorkspaceTab =
  | 'registry'
  | 'districts'
  | 'map'
  | 'reservoirs'
  | 'facilities'
  | 'verification'
  | 'publication'
  | 'health';

export interface InfrastructureIntelligenceViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
}

export function InfrastructureIntelligenceView({
  profile,
  locale,
  t,
  onNavigate,
}: InfrastructureIntelligenceViewProps) {
  const it = t.infrastructureIntelligence;
  const [tab, setTab] = useState<WorkspaceTab>('registry');
  const [filters, setFilters] = useState<InfrastructureFilterState>(DEFAULT_INFRASTRUCTURE_FILTERS);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [selectedAssetRef, setSelectedAssetRef] = useState<string | null>(null);

  const canWrite = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_WRITE);
  const canInspect = canWrite || hasPermission(profile.role, PERMISSIONS.INSPECTIONS_EXECUTE);
  const canVerify =
    hasPermission(profile.role, PERMISSIONS.INSPECTIONS_VERIFY) ||
    hasPermission(profile.role, PERMISSIONS.INSPECTIONS_CLOSE);
  const canPublish = hasPermission(profile.role, PERMISSIONS.INSPECTIONS_CLOSE);
  const canLink =
    canWrite ||
    hasPermission(profile.role, PERMISSIONS.INSPECTIONS_ASSIGN) ||
    hasPermission(profile.role, PERMISSIONS.INSPECTIONS_CLOSE) ||
    hasPermission(profile.role, PERMISSIONS.LEAKAGE_TRIAGE);

  const ii = useInfrastructureIntelligence(filters);

  const selectedAsset = useMemo(
    () => ii.assets.find((a) => a.assetRef === selectedAssetRef) ?? null,
    [ii.assets, selectedAssetRef],
  );

  const handleUpdatedAsset = (updated: InfrastructureAssetDto) => {
    setSelectedAssetRef(updated.assetRef);
  };

  const overview = ii.overview;

  return (
    <section aria-label={it.title} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-civic-navy">{it.title}</h1>
            {overview ? (
              <Badge
                tone={
                  overview.persistenceMode === 'POSTGRES'
                    ? 'success'
                    : overview.persistenceMode === 'IN_MEMORY_DEMO'
                      ? 'provenance'
                      : 'warning'
                }
              >
                {overview.persistenceMode}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">{it.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate ? (
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<Database className="h-3.5 w-3.5" />}
              onClick={() => onNavigate('data_imports')}
            >
              {t.dataImports.actions.openModule}
            </Button>
          ) : null}
          {canWrite ? (
            <Button
              size="sm"
              variant="primary"
              leadingIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setRegisterOpen(true)}
            >
              {it.actions.register}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={ii.refresh}
          >
            {it.actions.refresh}
          </Button>
        </div>
      </div>

      {/* Mandatory transparency banners */}
      <div className="space-y-2">
        {!canWrite ? (
          <div className="rounded-sm border border-border-default bg-surface-subtle px-4 py-2 text-xs text-ink-secondary">
            {it.readOnlyNotice}
          </div>
        ) : null}
        {overview?.hasSyntheticData ? (
          <div
            role="note"
            className="flex items-start gap-2 rounded-sm border border-provenance-border bg-provenance-bg px-4 py-2 text-xs text-provenance-ink"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{it.demoBanner}</span>
          </div>
        ) : null}
      </div>

      {/* KPI Strip */}
      {overview ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.totalAssets}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
              {overview.totalAssets}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.healthy}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-status-success-fg">
              {overview.healthyCount}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.needsAttention}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-status-warning-fg">
              {overview.needsAttentionCount}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.critical}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-status-danger-fg">
              {overview.criticalCount}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.mapped}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
              {overview.mappedAssets} / {overview.unmappedAssets}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.reservoirs}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-water-teal">
              {overview.reservoirCount}
              {overview.averageReservoirStoragePct != null
                ? ` (${overview.averageReservoirStoragePct.toFixed(0)}%)`
                : ''}
            </div>
          </Card>
          <Card padded className="p-3">
            <div className="text-[10px] font-medium text-ink-muted">{it.kpis.linkedIncidents}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
              {overview.linkedComplaintsCount + overview.linkedLeakageCount}
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-border-default">
        {(
          [
            { id: 'registry', label: it.tabs.registry },
            { id: 'districts', label: it.tabs.districts },
            { id: 'map', label: it.tabs.map },
            { id: 'reservoirs', label: it.tabs.reservoirs },
            { id: 'facilities', label: it.tabs.facilities },
            {
              id: 'verification',
              label: `${it.tabs.verification} (${ii.verificationQueue.length})`,
            },
            { id: 'publication', label: it.tabs.publication },
            { id: 'health', label: it.tabs.health },
          ] as Array<{ id: WorkspaceTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
              tab === item.id
                ? 'border-civic-navy text-civic-navy'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      {(tab === 'registry' || tab === 'map') ? (
        <Card padded className="p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <Input
                value={filters.search}
                onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
                placeholder={it.filters.searchPlaceholder}
                aria-label={it.filters.searchPlaceholder}
              />
            </div>
            <Select
              aria-label={it.filters.allCategories}
              value={filters.category}
              onValueChange={(v) =>
                setFilters((p) => ({ ...p, category: v as InfrastructureCategory | '' }))
              }
              options={[
                { value: '', label: it.filters.allCategories },
                ...INFRASTRUCTURE_CATEGORIES.map((c) => ({ value: c, label: it.categories[c] })),
              ]}
            />
            <Select
              aria-label={it.filters.allDistricts}
              value={filters.districtCode}
              onValueChange={(v) => setFilters((p) => ({ ...p, districtCode: v }))}
              options={[
                { value: '', label: it.filters.allDistricts },
                ...TN_DISTRICT_OPTIONS.map((d) => ({
                  value: d.code,
                  label: locale === 'ta' ? d.nameTa : d.nameEn,
                })),
              ]}
            />
            <Select
              aria-label={it.filters.allConditions}
              value={filters.conditionStatus}
              onValueChange={(v) =>
                setFilters((p) => ({
                  ...p,
                  conditionStatus: v as InfrastructureHealthStatus | '',
                }))
              }
              options={[
                { value: '', label: it.filters.allConditions },
                ...INFRASTRUCTURE_HEALTH_STATUSES.map((s) => ({
                  value: s,
                  label: it.conditions[s],
                })),
              ]}
            />
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <Select
                  aria-label={it.filters.allSources}
                  value={filters.dataSource}
                  onValueChange={(v) =>
                    setFilters((p) => ({ ...p, dataSource: v as InfrastructureDataSource | '' }))
                  }
                  options={[
                    { value: '', label: it.filters.allSources },
                    ...INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                      value: s,
                      label: it.dataSources[s],
                    })),
                  ]}
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFilters(DEFAULT_INFRASTRUCTURE_FILTERS)}
                title={it.actions.resetFilters}
                aria-label={it.actions.resetFilters}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Content */}
      {ii.errorCode ? (
        <ErrorState
          title={it.errorTitle}
          description={ii.errorMessage ?? it.errorTitle}
          retryLabel={t.states.retry}
          onRetry={ii.refresh}
        />
      ) : ii.loading && !overview ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          {tab === 'registry' ? (
            ii.assets.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
                title={it.tabs.registry}
                description={it.empty}
              />
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Reference</th>
                      <th className="px-4 py-2.5 font-medium">Asset</th>
                      <th className="px-4 py-2.5 font-medium">Category</th>
                      <th className="px-4 py-2.5 font-medium">District</th>
                      <th className="px-4 py-2.5 font-medium">Health</th>
                      <th className="px-4 py-2.5 font-medium">Operational</th>
                      <th className="px-4 py-2.5 font-medium">Source</th>
                      <th className="px-4 py-2.5 font-medium">Last Inspection</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {ii.assets.map((asset) => (
                      <tr
                        key={asset.assetRef}
                        onClick={() => setSelectedAssetRef(asset.assetRef)}
                        className="cursor-pointer transition-colors hover:bg-surface-subtle"
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-civic-navy whitespace-nowrap">
                          {asset.assetRef}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-ink-primary">
                            {locale === 'ta' ? asset.nameTa : asset.nameEn}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {asset.adminJurisdiction}
                            {asset.coordinateStatus === 'UNMAPPED' ? ' · UNMAPPED' : ''}
                            {(asset.isActive ?? true) === false ? ` · ${it.waterWorkflow.inactiveBadge}` : ''}
                            {asset.completeness ? ` · ${asset.completeness.scorePct}%` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary whitespace-nowrap">
                          {it.categories[asset.category]}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary whitespace-nowrap">
                          {locale === 'ta' ? asset.districtNameTa : asset.districtNameEn}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <Badge tone={conditionBadgeTone(asset.conditionStatus)}>
                            {it.conditions[asset.conditionStatus]}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <Badge tone={operationalBadgeTone(asset.operationalStatus)}>
                            {it.operational[asset.operationalStatus]}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge tone={dataSourceBadgeTone(asset.dataSource)}>
                              {it.dataSources[asset.dataSource]}
                            </Badge>
                            {asset.verificationStatus === 'VERIFIED' ? (
                              <Badge tone={verificationBadgeTone('VERIFIED')}>
                                {it.verificationStatuses.VERIFIED}
                              </Badge>
                            ) : null}
                            {asset.publicationStatus === 'PUBLISHED' ? (
                              <Badge tone={publicationBadgeTone('PUBLISHED')}>
                                {it.publicationStatuses.PUBLISHED}
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-ink-muted tabular-nums whitespace-nowrap">
                          {formatInfraDate(asset.lastInspectionAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )
          ) : null}

          {tab === 'districts' ? (
            <DistrictDirectoryPanel
              districts={ii.districtSummary}
              locale={locale}
              t={t}
              onSelectDistrict={(code) => {
                setFilters((p) => ({ ...p, districtCode: code }));
                setTab('registry');
              }}
            />
          ) : null}

          {tab === 'verification' ? (
            <VerificationQueuePanel
              items={ii.verificationQueue}
              currentUserId={profile.id}
              canVerify={canVerify}
              locale={locale}
              t={t}
              onVerifyAsset={async (ref, input) => {
                await ii.verifyAsset(ref, input);
              }}
              onVerifyObservation={async (id, input) => {
                await ii.verifyWaterObservation(id, input);
              }}
            />
          ) : null}

          {tab === 'publication' ? (
            <PublicationPanel
              overview={ii.publicationOverview}
              currentUserId={profile.id}
              canPublish={canPublish}
              locale={locale}
              t={t}
              onPublishAsset={async (ref, input) => {
                await ii.publishAsset(ref, input);
              }}
              onUnpublishAsset={async (ref, input) => {
                await ii.unpublishAsset(ref, input);
              }}
              onPublishObservation={async (id, input) => {
                await ii.publishWaterObservation(id, input);
              }}
              onUnpublishObservation={async (id, input) => {
                await ii.unpublishWaterObservation(id, input);
              }}
            />
          ) : null}

          <div className={tab === 'map' ? 'block' : 'hidden'}>
            <InfrastructureMapPanel
              features={ii.mapFeatures}
              locale={locale}
              visible={tab === 'map'}
              t={t}
              onSelectAssetRef={setSelectedAssetRef}
            />
          </div>

          {tab === 'reservoirs' ? (
            <ReservoirIntelligencePanel
              reservoirs={ii.reservoirs}
              canWrite={canWrite}
              locale={locale}
              t={t}
              onSelectAssetRef={setSelectedAssetRef}
              onRecordObservation={async (ref, input) => {
                await ii.recordReservoirObservation(ref, input);
              }}
            />
          ) : null}

          {tab === 'facilities' ? (
            <FacilitiesMonitoringPanel
              facilities={ii.facilities}
              locale={locale}
              t={t}
              onSelectAsset={(asset) => setSelectedAssetRef(asset.assetRef)}
            />
          ) : null}

          {tab === 'health' && overview ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card padded className="space-y-3">
                <h2 className="text-sm font-semibold text-civic-navy">Condition Distribution</h2>
                <ul className="space-y-2.5 text-xs">
                  {INFRASTRUCTURE_HEALTH_STATUSES.map((status) => {
                    const count = overview.byCondition[status] ?? 0;
                    const pct = overview.totalAssets > 0 ? (count / overview.totalAssets) * 100 : 0;
                    return (
                      <li key={status} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-ink-primary">{it.conditions[status]}</span>
                          <span className="tabular-nums text-ink-muted">
                            {count} ({pct.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-surface-subtle">
                          <div
                            className="h-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: CONDITION_COLORS[status],
                            }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>

              <Card padded className="space-y-3">
                <h2 className="text-sm font-semibold text-civic-navy">Category Breakdown</h2>
                <ul className="divide-y divide-border-subtle text-xs">
                  {INFRASTRUCTURE_CATEGORIES.map((cat) => (
                    <li key={cat} className="flex items-center justify-between py-2">
                      <span className="text-ink-primary">{it.categories[cat]}</span>
                      <span className="font-semibold tabular-nums text-civic-navy">
                        {overview.byCategory[cat] ?? 0}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          ) : null}
        </>
      )}

      <AssetRegistrationModal
        open={registerOpen}
        locale={locale}
        t={t}
        onOpenChange={setRegisterOpen}
        onCreate={async (input) => {
          await ii.createAsset(input);
        }}
      />

      <InfrastructureAssetDrawer
        asset={selectedAsset}
        open={selectedAsset !== null}
        canWrite={canWrite}
        canInspect={canInspect}
        canLink={canLink}
        locale={locale}
        t={t}
        onOpenChange={(open) => {
          if (!open) setSelectedAssetRef(null);
        }}
        onUpdated={handleUpdatedAsset}
        onUpdateAsset={ii.updateAsset}
        onUpdateStatus={ii.updateStatus}
        onRecordInspection={ii.recordInspection}
        onRecordMaintenance={ii.recordMaintenance}
        onLinkIncident={ii.linkIncident}
        onUnlinkIncident={ii.unlinkIncident}
        onSetActive={ii.setAssetActive}
        onRecordWaterObservation={ii.recordWaterObservation}
      />
    </section>
  );
}

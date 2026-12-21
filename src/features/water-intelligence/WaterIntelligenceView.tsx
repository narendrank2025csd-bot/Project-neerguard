import { AlertTriangle, Database, RefreshCw, Calculator } from 'lucide-react';
import { useState } from 'react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import { DATA_ORIGINS, type DataOrigin, type SupportedLocale } from '../../../shared/enums.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
} from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';
import { AnomalyIntelligencePanel } from './AnomalyIntelligencePanel.tsx';
import { ConsumptionIntelligencePanel } from './ConsumptionIntelligencePanel.tsx';
import { DataQualityPanel } from './DataQualityPanel.tsx';
import { DistributionAnalysisPanel } from './DistributionAnalysisPanel.tsx';
import { NrwIntelligencePanel } from './NrwIntelligencePanel.tsx';
import { RecomputeDialog } from './RecomputeDialog.tsx';
import { SupplyDemandPanel } from './SupplyDemandPanel.tsx';
import {
  useWaterIntelligence,
  type WaterIntelligenceFilterState,
} from './useWaterIntelligence.ts';

type TabId = 'distribution' | 'consumption' | 'nrw' | 'supplyDemand' | 'anomalies' | 'dataQuality';

const DEFAULT_FILTERS: WaterIntelligenceFilterState = {
  startDate: '',
  endDate: '',
  zoneId: '',
  dataOrigin: '',
};

export interface WaterIntelligenceViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
}

export function WaterIntelligenceView({ profile, locale, t }: WaterIntelligenceViewProps) {
  const [activeTab, setActiveTab] = useState<TabId>('distribution');
  const [filters, setFilters] = useState<WaterIntelligenceFilterState>(DEFAULT_FILTERS);
  const [recomputeOpen, setRecomputeOpen] = useState(false);

  const { overview, loading, errorCode, errorMessage, refresh, recompute } =
    useWaterIntelligence(filters);

  const canWrite = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_WRITE);

  const tabs: { id: TabId; label: string }[] = [
    { id: 'distribution', label: t.waterIntelligence.tabs.distribution },
    { id: 'consumption', label: t.waterIntelligence.tabs.consumption },
    { id: 'nrw', label: t.waterIntelligence.tabs.nrw },
    { id: 'supplyDemand', label: t.waterIntelligence.tabs.supplyDemand },
    { id: 'anomalies', label: t.waterIntelligence.tabs.anomalies },
    { id: 'dataQuality', label: t.waterIntelligence.tabs.dataQuality },
  ];

  const zoneOptions = [
    { value: '__all__', label: t.waterIntelligence.filters.allZones },
    ...(overview?.availableZones ?? []).map((z) => ({
      value: z.id,
      label: `${z.code} — ${locale === 'ta' ? z.nameTa : z.nameEn}`,
    })),
  ];

  const originOptions = [
    { value: '__all__', label: t.waterIntelligence.filters.allOrigins },
    ...DATA_ORIGINS.map((o) => ({ value: o, label: t.origins[o] })),
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border-default pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">
            {t.waterIntelligence.title}
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-ink-secondary">
            {t.waterIntelligence.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t.waterIntelligence.filters.refresh}
          </Button>
          {canWrite ? (
            <Button size="sm" onClick={() => setRecomputeOpen(true)}>
              <Calculator className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t.waterIntelligence.recompute.button}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-border-default bg-surface-card p-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          label={t.waterIntelligence.filters.startDate}
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters((prev) => ({ ...prev, startDate: e.target.value }))}
        />
        <Input
          label={t.waterIntelligence.filters.endDate}
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters((prev) => ({ ...prev, endDate: e.target.value }))}
        />
        <Select
          label={t.waterIntelligence.filters.zone}
          value={filters.zoneId || '__all__'}
          onValueChange={(val) => setFilters((prev) => ({ ...prev, zoneId: val === '__all__' ? '' : val }))}
          options={zoneOptions}
        />
        <Select
          label={t.waterIntelligence.filters.origin}
          value={filters.dataOrigin || '__all__'}
          onValueChange={(val) =>
            setFilters((prev) => ({
              ...prev,
              dataOrigin: val === '__all__' ? '' : (val as DataOrigin),
            }))
          }
          options={originOptions}
        />
        <div className="flex items-end">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => setFilters(DEFAULT_FILTERS)}
          >
            {t.waterIntelligence.filters.applyReset}
          </Button>
        </div>
      </div>

      {overview?.distribution.provenance.hasSyntheticData ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-md border border-provenance-border bg-provenance-bg px-4 py-2.5 text-xs text-provenance-ink"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.waterIntelligence.banners.synthetic}</span>
        </div>
      ) : null}

      {overview?.distribution.overlap.overlapDetected ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-md border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-xs text-status-warning-fg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.waterIntelligence.banners.overlapExcluded}</span>
        </div>
      ) : null}

      <nav aria-label={t.waterIntelligence.title} className="flex flex-wrap gap-1 border-b border-border-default">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`border-b-2 px-3.5 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-water-teal text-ink-primary'
                  : 'border-transparent text-ink-secondary hover:border-border-default hover:text-ink-primary'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {errorCode === 'DATABASE_NOT_CONFIGURED' ? (
        <EmptyState
          icon={<Database className="h-5 w-5" aria-hidden="true" />}
          title={t.waterIntelligence.dbUnavailable.title}
          description={t.waterIntelligence.dbUnavailable.body}
        />
      ) : errorCode ? (
        <ErrorState
          title={t.waterIntelligence.errors.loadTitle}
          description={errorMessage ?? t.waterIntelligence.errors.loadBody}
          retryLabel={t.states.retry}
          onRetry={refresh}
        />
      ) : loading || !overview ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : activeTab === 'distribution' ? (
        <DistributionAnalysisPanel data={overview.distribution} locale={locale} t={t} />
      ) : activeTab === 'consumption' ? (
        <ConsumptionIntelligencePanel data={overview.consumption} locale={locale} t={t} />
      ) : activeTab === 'nrw' ? (
        <NrwIntelligencePanel data={overview.nrw} locale={locale} t={t} />
      ) : activeTab === 'supplyDemand' ? (
        <SupplyDemandPanel data={overview.supplyDemand} locale={locale} t={t} />
      ) : activeTab === 'anomalies' ? (
        <AnomalyIntelligencePanel data={overview.anomalies} t={t} />
      ) : (
        <DataQualityPanel data={overview.dataQuality} t={t} />
      )}

      {canWrite ? (
        <RecomputeDialog
          open={recomputeOpen}
          onOpenChange={setRecomputeOpen}
          zones={overview?.availableZones ?? []}
          onRecompute={recompute}
          onCompleted={refresh}
          t={t}
        />
      ) : null}
    </div>
  );
}

import { AlertTriangle, Database } from 'lucide-react';
import { useState } from 'react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { EmptyState, ErrorState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';
import { SectionHeader } from '../dashboard/SectionHeader.tsx';
import type { OperationalRouteId } from '../../app/route-config.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { CitizenActivityPanel } from './CitizenActivityPanel.tsx';
import { DataReadinessStrip } from '../data-imports/DataReadinessStrip.tsx';
import { InfrastructureSummaryStrip } from '../infrastructure-intelligence/InfrastructureSummaryStrip.tsx';
import { CommandCentreHeader } from './CommandCentreHeader.tsx';
import { CommandCentreKpis } from './CommandCentreKpis.tsx';
import { DistrictComparisonTable } from './DistrictComparisonTable.tsx';
import { OperationalStatusSummary } from './OperationalStatusSummary.tsx';
import { SupplyTrendChart } from './SupplyTrendChart.tsx';
import { useCommandCentre, type CommandCentreFilterState } from './useCommandCentre.ts';
import { WaterBalanceBreakdownChart } from './WaterBalanceBreakdownChart.tsx';

const DEFAULT_FILTERS: CommandCentreFilterState = {
  startDate: '',
  endDate: '',
  districtId: '',
  dataOrigin: '',
};

export interface CommandCentreViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
  onNavigate?: (route: OperationalRouteId) => void;
}

export function CommandCentreView({ profile, locale, t, onNavigate }: CommandCentreViewProps) {
  const [filters, setFilters] = useState<CommandCentreFilterState>(DEFAULT_FILTERS);
  const canReadWater = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_READ);
  const canReadLeakage = hasPermission(profile.role, PERMISSIONS.LEAKAGE_READ);
  const canReadGeographic = hasPermission(profile.role, PERMISSIONS.GIS_READ);
  const canReadComplaints = hasPermission(profile.role, PERMISSIONS.INSPECTIONS_READ);
  const { districts, overview, loading, errorCode, errorMessage, refresh } =
    useCommandCentre(filters);

  const roleLabel = profile.role ? t.roles[profile.role] : t.roles.UNASSIGNED;
  const scopeLabel = profile.scope.hasStatewideRead
    ? t.shell.statewide
    : `${t.shell.scopedCounts}: ${profile.scope.districtIds.length} / ${profile.scope.zoneIds.length}`;

  const originLabel = overview
    ? overview.provenance.dominantOrigin === 'NONE'
      ? t.dashboard.noOperationalData
      : overview.provenance.dominantOrigin === 'MIXED'
        ? t.commandCentre.provenance.mixed
        : t.origins[overview.provenance.dominantOrigin]
    : t.dashboard.noOperationalData;

  return (
    <div className="space-y-6">
      <CommandCentreHeader
        filters={filters}
        onFiltersChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
        onRefresh={refresh}
        loading={loading}
        districts={districts}
        locale={locale}
        roleLabel={roleLabel}
        scopeLabel={scopeLabel}
        t={t}
      />

      {overview?.provenance.hasSyntheticData ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-md border border-provenance-border bg-provenance-bg px-4 py-2.5 text-xs text-provenance-ink"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.commandCentre.provenance.syntheticBanner}</span>
        </div>
      ) : null}

      {errorCode === 'DATABASE_NOT_CONFIGURED' ? (
        <EmptyState
          icon={<Database className="h-5 w-5" aria-hidden="true" />}
          title={t.commandCentre.dbUnavailable.title}
          description={t.commandCentre.dbUnavailable.body}
        />
      ) : errorCode ? (
        <ErrorState
          title={t.commandCentre.errors.loadTitle}
          description={errorMessage ?? t.commandCentre.errors.loadBody}
          retryLabel={t.states.retry}
          onRetry={refresh}
        />
      ) : (
        <>
          <CommandCentreKpis overview={overview} loading={loading} t={t} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <WaterBalanceBreakdownChart
              waterBalance={overview?.waterBalance ?? null}
              loading={loading}
              originLabel={originLabel}
              t={t}
            />
            <SupplyTrendChart
              trends={overview?.supplyTrends ?? []}
              loading={loading}
              originLabel={originLabel}
              t={t}
            />
          </div>

          <section className="space-y-3">
            <SectionHeader
              title={t.commandCentre.table.sectionTitle}
              description={t.commandCentre.table.sectionDescription}
            />
            <DistrictComparisonTable
              rows={overview?.districtComparisons ?? []}
              loading={loading}
              locale={locale}
              t={t}
            />
          </section>

          <OperationalStatusSummary
            anomalies={overview?.anomalies ?? null}
            inspections={overview?.inspections ?? null}
            loading={loading}
            t={t}
          />
        </>
      )}

      {canReadGeographic ? (
        <DataReadinessStrip t={t} onNavigate={onNavigate} />
      ) : null}

      {canReadGeographic ? (
        <InfrastructureSummaryStrip t={t} onNavigate={onNavigate} />
      ) : null}

      <CitizenActivityPanel
        locale={locale}
        t={t}
        onNavigate={onNavigate}
        canReadWater={canReadWater}
        canReadLeakage={canReadLeakage}
        canReadGeographic={canReadGeographic}
        canReadComplaints={canReadComplaints}
      />
    </div>
  );
}

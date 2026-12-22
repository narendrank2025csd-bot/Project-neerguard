import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  WATER_AVAILABILITY_STATES,
  type PublicDistrictWaterDto,
  type WaterAvailabilityState,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import { DistrictWaterProfilePanel } from './DistrictWaterProfilePanel.tsx';

export interface WaterInfoViewProps {
  districts: readonly PublicDistrictWaterDto[];
  loading: boolean;
  locale: SupportedLocale;
  t: Messages;
  initialDistrictCode?: string | null;
  onViewDistrictOnMap?: (districtCode: string) => void;
  onReportIssue?: () => void;
}

export function WaterInfoView({
  districts,
  loading,
  locale,
  t,
  initialDistrictCode,
  onViewDistrictOnMap,
  onReportIssue,
}: WaterInfoViewProps) {
  const pt = t.portal;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WaterAvailabilityState>('ALL');
  const [profileDistrictCode, setProfileDistrictCode] = useState(
    initialDistrictCode || 'TN-CHE',
  );

  useEffect(() => {
    if (initialDistrictCode) {
      setProfileDistrictCode(initialDistrictCode);
    }
  }, [initialDistrictCode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return districts.filter((d) => {
      if (statusFilter !== 'ALL' && d.availability !== statusFilter) return false;
      if (!q) return true;
      return `${d.code} ${d.nameEn} ${d.nameTa} ${d.utilityNameEn}`.toLowerCase().includes(q);
    });
  }, [districts, search, statusFilter]);

  const chartData = filtered
    .filter((d) => d.dailySupplyMld !== null && d.targetSupplyMld !== null)
    .map((d) => ({
      name: locale === 'ta' ? d.nameTa : d.nameEn,
      actual: d.dailySupplyMld as number,
      target: d.targetSupplyMld as number,
    }));

  const statusTextClass = (state: WaterAvailabilityState | 'UNAVAILABLE') => {
    if (state === 'NORMAL') return 'text-status-success-fg font-semibold';
    if (state === 'LIMITED') return 'text-status-warning-fg font-semibold';
    if (state === 'UNAVAILABLE') return 'text-ink-muted font-medium';
    return 'text-status-danger-fg font-semibold';
  };

  return (
    <div className="space-y-8">
      <div className="space-y-2 border-b border-border-subtle pb-6">
        <h1 className="text-2xl font-semibold text-civic-navy">{pt.waterInfo.title}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">
          {pt.waterInfo.subtitle}
        </p>
      </div>

      {/* Comprehensive District Water Information Profile (All 38 Districts) */}
      <DistrictWaterProfilePanel
        selectedDistrictCode={profileDistrictCode}
        onSelectDistrictCode={setProfileDistrictCode}
        locale={locale}
        t={t}
        onViewOnMap={onViewDistrictOnMap}
        onReportIssue={onReportIssue}
      />

      {/* Interactive Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <Input
            label={pt.waterInfo.searchLabel}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={pt.waterInfo.searchPlaceholder}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-border-default bg-surface-subtle p-1">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-surface-card text-civic-navy shadow-card'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {pt.waterInfo.filterAll}
          </button>
          {WATER_AVAILABILITY_STATES.map((state) => (
            <button
              key={state}
              type="button"
              onClick={() => setStatusFilter(state)}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === state
                  ? 'bg-surface-card text-civic-navy shadow-card'
                  : 'text-ink-muted hover:text-ink-primary'
              }`}
            >
              {pt.availability[state]}
            </button>
          ))}
        </div>
      </div>

      {/* Supply vs Target Chart */}
      <section className="rounded-md border border-border-subtle bg-surface-card p-6">
        <div className="mb-4 space-y-1">
          <h2 className="text-base font-semibold text-civic-navy">{pt.waterInfo.chartTitle}</h2>
          <p className="text-xs text-ink-muted">{pt.waterInfo.chartSubtitle}</p>
        </div>

        <div className="h-64 w-full">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-ink-muted">
              {filtered.length === 0 ? pt.waterInfo.empty : pt.unavailableData.noSupplyData}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#d6dfe6" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#33475b' }}
                  axisLine={{ stroke: '#c3cfd9' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#52667a' }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#c3cfd9',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="target"
                  name={pt.waterInfo.targetLegend}
                  fill="#c3cfd9"
                  radius={[2, 2, 0, 0]}
                />
                <Bar
                  dataKey="actual"
                  name={pt.waterInfo.actualLegend}
                  fill="#0b6e75"
                  radius={[2, 2, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* District Table */}
      {loading ? (
        <Skeleton className="h-56 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState title={pt.waterInfo.empty} description={pt.waterInfo.subtitle} />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border-subtle bg-surface-card">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-default bg-surface-subtle text-ink-secondary">
                <th className="px-4 py-3 font-semibold">{pt.waterInfo.colDistrict}</th>
                <th className="px-4 py-3 font-semibold">{pt.waterInfo.colStatus}</th>
                <th className="px-4 py-3 text-right font-semibold">{pt.waterInfo.colSupply}</th>
                <th className="px-4 py-3 text-right font-semibold">{pt.waterInfo.colAttainment}</th>
                <th className="px-4 py-3 text-right font-semibold">{pt.waterInfo.colStorage}</th>
                <th className="px-4 py-3 font-semibold">{pt.waterInfo.colSchedule}</th>
                <th className="px-4 py-3 text-right font-semibold">
                  {pt.waterInfo.colOpenReports}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filtered.map((d) => {
                const name = locale === 'ta' ? d.nameTa : d.nameEn;
                const utility = locale === 'ta' ? d.utilityNameTa : d.utilityNameEn;
                const schedule = locale === 'ta' ? d.supplyScheduleTa : d.supplyScheduleEn;
                const advisory = locale === 'ta' ? d.advisoryTa : d.advisoryEn;

                return (
                  <tr key={d.code} className="hover:bg-surface-hover">
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-semibold text-civic-navy">{name}</div>
                      <div className="mt-0.5 text-ink-muted">
                        {utility} · <span className="font-mono">{d.code}</span>
                      </div>
                      {advisory ? (
                        <p className="mt-1.5 text-[11px] text-status-warning-fg">
                          {pt.waterInfo.advisoryLabel}: {advisory}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className={statusTextClass(d.availability)}>
                        {pt.availability[d.availability]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums text-ink-primary">
                      {d.dailySupplyMld !== null && d.targetSupplyMld !== null
                        ? `${d.dailySupplyMld} / ${d.targetSupplyMld}`
                        : pt.unavailableData.value}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums text-ink-primary">
                      {d.attainmentPct !== null ? `${d.attainmentPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums text-ink-primary">
                      {d.storageIndexPct !== null ? `${d.storageIndexPct}%` : '—'}
                    </td>
                    <td className="px-4 py-3.5 align-top text-ink-secondary">
                      {schedule ?? pt.unavailableData.schedulePending}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top font-mono tabular-nums text-civic-navy">
                      {d.openComplaints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

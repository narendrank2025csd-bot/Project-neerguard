import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { ConsumptionIntelligenceDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmt(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : '—';
}

export function ConsumptionIntelligencePanel({
  data,
  locale,
  t,
}: {
  data: ConsumptionIntelligenceDto;
  locale: SupportedLocale;
  t: Messages;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-default bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary">
        <span>{t.waterIntelligence.consumption.note}</span>
        <Badge tone="info">{t.waterIntelligence.consumption.billingLagBadge}</Badge>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.consumption.billedAuthorised}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.billedAuthorisedKl, 0)} <span className="text-sm font-normal text-ink-secondary">kL</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.consumption.unbilledAuthorised}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.unbilledAuthorisedKl, 0)} <span className="text-sm font-normal text-ink-secondary">kL</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.consumption.normalisedDaily}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.dailyConsumptionKl, 1)} <span className="text-sm font-normal text-ink-secondary">kL/d</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.consumption.billingLagShare}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.billingLagSharePct !== null ? `${fmt(data.summary.billingLagSharePct, 2)}%` : '—'}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.consumption.trendTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.trends.length === 0 ? (
            <EmptyState
              title={t.waterIntelligence.common.noData}
              description={t.waterIntelligence.consumption.note}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...data.trends]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d5dde5" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="billedAuthorisedKl"
                    stackId="a"
                    fill="#0f4c81"
                    name={t.waterIntelligence.consumption.billedAuthorised}
                  />
                  <Bar
                    dataKey="unbilledAuthorisedKl"
                    stackId="a"
                    fill="#0e7490"
                    name={t.waterIntelligence.consumption.unbilledAuthorised}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.consumption.tableTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.common.zone}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.dailyTotal}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.dailyBilledMetered}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.dailyBilledUnmetered}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.dailyUnbilled}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.dailyLag}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.waterIntelligence.consumption.lagSharePct}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {data.zones.map((row) => (
                <tr key={row.zoneId} className="hover:bg-surface-hover">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink-primary">{row.zoneCode}</div>
                    <div className="text-[11px] text-ink-secondary">
                      {locale === 'ta' ? row.zoneNameTa : row.zoneNameEn}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums">{fmt(row.dailyConsumptionKl, 1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.dailyBilledMeteredKl, 1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.dailyBilledUnmeteredKl, 1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.dailyUnbilledAuthorisedKl, 1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.dailyBillingLagAdjustmentKl, 1)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {row.billingLagSharePct !== null ? `${fmt(row.billingLagSharePct, 2)}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

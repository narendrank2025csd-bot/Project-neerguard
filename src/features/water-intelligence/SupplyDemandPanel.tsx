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
import type { SupplyDemandDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmt(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : '—';
}

export function SupplyDemandPanel({
  data,
  locale,
  t,
}: {
  data: SupplyDemandDto;
  locale: SupportedLocale;
  t: Messages;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5 rounded-md border border-border-default bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary">
        <p role="note">{t.waterIntelligence.supplyDemand.disclaimer}</p>
        <p className="text-[11px]">{t.waterIntelligence.supplyDemand.forecastNote}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.supplyDemand.ratio}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.recordedSupplyDemandRatioPct !== null
              ? `${fmt(data.summary.recordedSupplyDemandRatioPct, 1)}%`
              : '—'}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.supplyDemand.varianceMld}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.supplyVarianceVsTargetMld, 3)}{' '}
            <span className="text-sm font-normal text-ink-secondary">MLD</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.supplyDemand.variancePct}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.supplyVarianceVsTargetPct !== null
              ? `${fmt(data.summary.supplyVarianceVsTargetPct, 1)}%`
              : '—'}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.supplyDemand.dailyConsumptionMld}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.dailyConsumptionMld, 3)}{' '}
            <span className="text-sm font-normal text-ink-secondary">MLD</span>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.supplyDemand.chartTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.trends.length === 0 ? (
            <EmptyState
              title={t.waterIntelligence.common.noData}
              description={t.waterIntelligence.supplyDemand.disclaimer}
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
                  <Bar dataKey="sivMld" fill="#0f4c81" name="SIV (MLD)" />
                  <Bar dataKey="dailyConsumptionMld" fill="#0e7490" name="Consumption (MLD)" />
                  <Bar dataKey="targetSupplyMld" fill="#94a3b8" name="Target (MLD)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.supplyDemand.tableTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.common.zone}</th>
                <th className="px-3 py-2.5 text-right font-medium">SIV (MLD)</th>
                <th className="px-3 py-2.5 text-right font-medium">Consumption (MLD)</th>
                <th className="px-3 py-2.5 text-right font-medium">Target (MLD)</th>
                <th className="px-3 py-2.5 text-right font-medium">Ratio %</th>
                <th className="px-3 py-2.5 text-right font-medium">Variance %</th>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.supplyDemand.signal}</th>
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
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.sivMld, 3)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.dailyConsumptionMld, 3)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.targetSupplyMld, 2)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {row.recordedSupplyDemandRatioPct !== null
                      ? `${fmt(row.recordedSupplyDemandRatioPct, 1)}%`
                      : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {row.supplyVarianceVsTargetPct !== null
                      ? `${fmt(row.supplyVarianceVsTargetPct, 1)}%`
                      : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge
                      tone={
                        row.imbalanceSignal === 'BALANCED'
                          ? 'success'
                          : row.imbalanceSignal === 'OVER_ACCOUNTED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {row.imbalanceSignal}
                    </Badge>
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

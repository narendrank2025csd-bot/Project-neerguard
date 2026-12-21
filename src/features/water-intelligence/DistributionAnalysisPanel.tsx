import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { DistributionAnalysisDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmt(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : '—';
}

export function DistributionAnalysisPanel({
  data,
  locale,
  t,
}: {
  data: DistributionAnalysisDto;
  locale: SupportedLocale;
  t: Messages;
}) {
  return (
    <div className="space-y-4">
      <p
        role="note"
        className="rounded-md border border-border-default bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary"
      >
        {t.waterIntelligence.distribution.disclaimer}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.distribution.netDailySupply}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.netDailySupplyMld, 3)} <span className="text-sm font-normal text-ink-secondary">MLD</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.distribution.grossLpcd}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.grossDmaSupplyLpcd, 1)} <span className="text-sm font-normal text-ink-secondary">LPCD</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.distribution.targetAttainment}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.targetSupplyAttainmentPct !== null ? `${fmt(data.summary.targetSupplyAttainmentPct, 1)}%` : '—'}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.distribution.meteringCoverage}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.connectionMeteringCoveragePct !== null
              ? `${fmt(data.summary.connectionMeteringCoveragePct, 1)}%`
              : '—'}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.distribution.trendTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.trends.length === 0 ? (
            <EmptyState
              title={t.waterIntelligence.common.noData}
              description={t.waterIntelligence.distribution.disclaimer}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[...data.trends]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d5dde5" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) =>
                      typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(3)} MLD` : '—'
                    }
                  />
                  <Line type="monotone" dataKey="sivMld" stroke="#0f4c81" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.distribution.tableTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.common.zone}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.sivKl}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.sivMld}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.lpcd}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.targetMld}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.attainmentPct}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.meteringPct}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.waterIntelligence.distribution.completenessPct}</th>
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
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {fmt(row.sivKl, 1)}
                    {row.sivStatus !== 'VALID_POSITIVE' ? (
                      <div className="mt-0.5">
                        <Badge tone="warning">{row.sivStatus}</Badge>
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.sivMld, 3)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.grossDmaSupplyLpcd, 1)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.targetSupplyMld, 2)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {row.targetSupplyAttainmentPct !== null ? `${fmt(row.targetSupplyAttainmentPct, 1)}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {row.connectionMeteringCoveragePct !== null
                      ? `${fmt(row.connectionMeteringCoveragePct, 1)}%`
                      : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {row.dataCompletenessPct !== null ? `${fmt(row.dataCompletenessPct, 1)}%` : '—'}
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

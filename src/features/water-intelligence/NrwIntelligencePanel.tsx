import { AlertTriangle } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { NrwIntelligenceDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmt(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : '—';
}

export function NrwIntelligencePanel({
  data,
  locale,
  t,
}: {
  data: NrwIntelligenceDto;
  locale: SupportedLocale;
  t: Messages;
}) {
  return (
    <div className="space-y-4">
      <p
        role="note"
        className="rounded-md border border-border-default bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary"
      >
        {t.waterIntelligence.nrw.disclaimer}
      </p>

      {data.summary.hasOverAccountedAnomaly ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger-fg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.waterIntelligence.nrw.negativeAlert}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.nrw.nrwVolume}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.nrwKl, 0)} <span className="text-sm font-normal text-ink-secondary">kL</span>
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {data.summary.nrwPct !== null ? `${fmt(data.summary.nrwPct, 1)}%` : '—'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.nrw.ufwVolume}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.ufwKl, 0)} <span className="text-sm font-normal text-ink-secondary">kL</span>
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {data.summary.ufwPct !== null ? `${fmt(data.summary.ufwPct, 1)}%` : '—'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.nrw.apparentLosses}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmt(data.summary.apparentLossesEstKl, 0)} <span className="text-sm font-normal text-ink-secondary">kL</span>
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {t.waterIntelligence.nrw.uncertainty}: ±{fmt(data.summary.uncertaintyMarginKl, 0)} kL
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.nrw.residualLoss}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            <span className={data.summary.estimatedResidualRealLossKl < 0 ? 'text-status-danger-fg' : ''}>
              {fmt(data.summary.estimatedResidualRealLossKl, 0)}
            </span>{' '}
            <span className="text-sm font-normal text-ink-secondary">kL</span>
            <div className="mt-1">
              <Badge tone={data.summary.confidenceBand === 'HIGH' ? 'success' : data.summary.confidenceBand === 'MEDIUM' ? 'warning' : 'danger'}>
                {t.waterIntelligence.nrw.confidence}: {data.summary.confidenceBand}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.nrw.chartTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {data.trends.length === 0 ? (
            <EmptyState
              title={t.waterIntelligence.common.noData}
              description={t.waterIntelligence.nrw.disclaimer}
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...data.trends]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d5dde5" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <ReferenceLine y={0} stroke="#52667a" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="sivKl" fill="#0f4c81" name="SIV (kL)" />
                  <Bar dataKey="nrwKl" fill="#d97706" name="NRW (kL)" />
                  <Bar dataKey="apparentLossesEstKl" fill="#0e7490" name="Apparent (kL)" />
                  <Bar dataKey="estimatedResidualRealLossKl" fill="#b91c1c" name="Residual Real Loss Est. (kL)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.nrw.tableTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.common.zone}</th>
                <th className="px-3 py-2.5 text-right font-medium">SIV (kL)</th>
                <th className="px-3 py-2.5 text-right font-medium">NRW (kL / %)</th>
                <th className="px-3 py-2.5 text-right font-medium">UFW (kL)</th>
                <th className="px-3 py-2.5 text-right font-medium">Apparent (kL)</th>
                <th className="px-3 py-2.5 text-right font-medium">Residual (kL)</th>
                <th className="px-3 py-2.5 font-medium">{t.waterIntelligence.nrw.confidence}</th>
                <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.nrw.hypothesis}</th>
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
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.sivKl, 0)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {fmt(row.nrwKl, 0)} / {row.nrwPct !== null ? `${fmt(row.nrwPct, 1)}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.ufwKl, 0)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.apparentLossesEstKl, 0)}</td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                      row.estimatedResidualRealLossKl < 0 ? 'text-status-danger-fg' : ''
                    }`}
                  >
                    {fmt(row.estimatedResidualRealLossKl, 0)}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={row.confidenceBand === 'HIGH' ? 'success' : row.confidenceBand === 'MEDIUM' ? 'warning' : 'danger'}>
                      {row.confidenceBand}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-[11px] text-ink-secondary">{row.dominantHypothesis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

import type { AnomalyIntelligenceDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmt(value: number | null | undefined, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
    : '—';
}

function severityTone(sev: string): 'danger' | 'warning' | 'info' | 'neutral' {
  if (sev === 'CRITICAL' || sev === 'HIGH') return 'danger';
  if (sev === 'MEDIUM') return 'warning';
  return 'info';
}

export function AnomalyIntelligencePanel({
  data,
  t,
}: {
  data: AnomalyIntelligenceDto;
  t: Messages;
}) {
  return (
    <div className="space-y-4">
      <p
        role="note"
        className="rounded-md border border-border-default bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary"
      >
        {t.waterIntelligence.anomalies.policyNote}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.anomalies.evaluatedTotal}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.evaluatedTotal}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.anomalies.persistedTotal}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.persistedTotal}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.anomalies.confirmedLeaks}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.confirmedLeakCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.anomalies.engineVersion}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm font-medium text-ink-primary">{data.ruleEngineVersion}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.anomalies.signalsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {data.evaluatedSignals.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t.waterIntelligence.common.noData}
                description={t.waterIntelligence.anomalies.policyNote}
              />
            </div>
          ) : (
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.anomalies.rule}</th>
                  <th className="px-3 py-2.5 font-medium">{t.waterIntelligence.common.zone}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.anomalies.observed}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.anomalies.baseline}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.anomalies.deltaPct}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.anomalies.zScore}</th>
                  <th className="px-3 py-2.5 font-medium">{t.waterIntelligence.anomalies.severity}</th>
                  <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.evaluatedSignals.map((sig) => (
                  <tr key={sig.dedupKey} className="hover:bg-surface-hover">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-ink-primary">{sig.ruleType}</div>
                      {sig.corroboratedSignals.length > 0 ? (
                        <div className="mt-0.5 text-[11px] text-ink-secondary">
                          {t.waterIntelligence.anomalies.crossTagPrefix} {sig.corroboratedSignals.join(', ')}
                        </div>
                      ) : null}
                      {sig.sensorCalibrationWarning ? (
                        <div className="mt-0.5 text-[11px] text-status-warning-fg">
                          {t.waterIntelligence.anomalies.calibrationWarning}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <div>{sig.zoneCode}</div>
                      {sig.meterCode ? <div className="text-[11px] text-ink-secondary">{sig.meterCode}</div> : null}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {fmt(sig.observedValue)} {sig.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {fmt(sig.baselineValue)} {sig.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {sig.deltaPct !== null ? `${fmt(sig.deltaPct, 1)}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(sig.zScore, 2)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={severityTone(sig.severity)}>{sig.severity}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone="neutral">{t.waterIntelligence.anomalies.suspected}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {data.contextWarnings.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">{t.waterIntelligence.anomalies.warningsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-ink-secondary">
            {data.contextWarnings.map((w, idx) => (
              <div key={`${w.zoneCode}-${w.meterCode ?? 'zone'}-${w.code}-${idx}`} className="flex flex-wrap items-center gap-2">
                <Badge tone="warning">{w.code}</Badge>
                <span className="font-medium text-ink-primary">{w.meterCode ?? w.zoneCode}</span>
                <span>{w.message}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

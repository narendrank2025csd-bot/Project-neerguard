import type { DataQualityDto } from '../../../shared/water-intelligence.ts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';

function fmtPct(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '—';
}

export function DataQualityPanel({ data, t }: { data: DataQualityDto; t: Messages }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.dataQuality.totalCompleteness}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmtPct(data.summary.totalCompletenessPct)}
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {data.summary.totalObservedValidSlots} / {data.summary.totalExpectedSlots}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.dataQuality.activeCompleteness}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {fmtPct(data.summary.activeMeterCompletenessPct)}
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {data.summary.activeObservedValidSlots} / {data.summary.activeExpectedSlots}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.dataQuality.interpolatedSlots} / {t.waterIntelligence.dataQuality.suspectSlots}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.interpolatedSlotCount} / {data.summary.suspectSlotCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-ink-secondary">
              {t.waterIntelligence.dataQuality.faultyMeters}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums text-ink-primary">
            {data.summary.faultyMeterCount}
            <div className="mt-1 text-xs font-normal text-ink-secondary">
              {t.waterIntelligence.dataQuality.duplicateSlots}: {data.summary.duplicateSlotCount} ·{' '}
              {t.waterIntelligence.dataQuality.windowMismatch}: {data.summary.windowMismatchCount}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.dataQuality.tableTitle}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {data.meters.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t.waterIntelligence.common.noData}
                description={t.waterIntelligence.dataQuality.noMismatch}
              />
            </div>
          ) : (
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.dataQuality.meter}</th>
                  <th className="px-3 py-2.5 font-medium">{t.waterIntelligence.common.status}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.dataQuality.expected}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t.waterIntelligence.dataQuality.observedValid}</th>
                  <th className="px-3 py-2.5 text-right font-medium">%</th>
                  <th className="px-3 py-2.5 text-center font-medium">{t.waterIntelligence.dataQuality.inTotal}</th>
                  <th className="px-3 py-2.5 text-center font-medium">{t.waterIntelligence.dataQuality.inActive}</th>
                  <th className="px-4 py-2.5 font-medium">{t.waterIntelligence.dataQuality.warnings}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.meters.map((m) => (
                  <tr key={m.meterId} className="hover:bg-surface-hover">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-ink-primary">{m.meterCode}</div>
                      <div className="text-[11px] text-ink-secondary">
                        {m.zoneCode} · {m.meterType}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        tone={
                          m.status === 'ACTIVE'
                            ? 'success'
                            : m.status === 'CALIBRATION_DUE'
                              ? 'warning'
                              : m.status === 'FAULTY'
                                ? 'danger'
                                : 'neutral'
                        }
                      >
                        {m.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.expectedSlots}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.observedValidSlots}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtPct(m.completenessPct)}</td>
                    <td className="px-3 py-2.5 text-center">{m.includedInTotal ? 'Yes' : 'No'}</td>
                    <td className="px-3 py-2.5 text-center">{m.includedInActive ? 'Yes' : 'No'}</td>
                    <td className="px-4 py-2.5 text-[11px] text-ink-secondary">
                      {m.warnings.length > 0 ? m.warnings.join(', ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">{t.waterIntelligence.dataQuality.mismatchesTitle}</CardTitle>
        </CardHeader>
        <CardContent className="text-xs">
          {data.billingTelemetryMismatches.length === 0 ? (
            <p className="text-ink-secondary">{t.waterIntelligence.dataQuality.noMismatch}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead className="border-b border-border-default bg-surface-subtle text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t.waterIntelligence.common.zone}</th>
                    <th className="px-3 py-2 font-medium">{t.waterIntelligence.dataQuality.billingPeriod}</th>
                    <th className="px-3 py-2 font-medium">{t.waterIntelligence.dataQuality.telemetrySpan}</th>
                    <th className="px-3 py-2 text-right font-medium">{t.waterIntelligence.dataQuality.missingDays}</th>
                    <th className="px-3 py-2 font-medium">{t.waterIntelligence.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.billingTelemetryMismatches.map((mm, idx) => (
                    <tr key={`${mm.zoneId}-${mm.billingPeriodStart}-${idx}`}>
                      <td className="px-3 py-2 font-medium text-ink-primary">{mm.zoneCode}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {mm.billingPeriodStart} → {mm.billingPeriodEnd}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {mm.telemetryStart ? `${mm.telemetryStart} → ${mm.telemetryEnd}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{mm.missingDaysCount}</td>
                      <td className="px-3 py-2">
                        <Badge tone={mm.mismatchType === 'NO_TELEMETRY' ? 'danger' : 'warning'}>
                          {mm.mismatchType}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { AlertTriangle, CheckCircle2, ClipboardCheck, Droplets, GitCompareArrows, Layers } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { LeakageOverviewDto } from '../../../shared/leakage-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import type { Messages } from '../../i18n/index.ts';

function bandTone(band: string | null) {
  if (band === 'CRITICAL') return 'danger' as const;
  if (band === 'HIGH') return 'warning' as const;
  if (band === 'MEDIUM') return 'info' as const;
  return 'neutral' as const;
}

export interface LeakageOverviewPanelProps {
  overview: LeakageOverviewDto;
  locale: SupportedLocale;
  t: Messages;
  onOpenCase: (caseId: string) => void;
}

export function LeakageOverviewPanel({
  overview,
  locale,
  t,
  onOpenCase,
}: LeakageOverviewPanelProps) {
  const { summary } = overview;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">{t.leakageIntelligence.kpi.totalCases}</span>
            <Layers className="h-4 w-4 text-civic-navy" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-civic-navy">{summary.totalCases}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {t.leakageIntelligence.kpi.unconfirmed}: {summary.unconfirmedCases}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">{t.leakageIntelligence.kpi.confirmedLeaks}</span>
            <CheckCircle2 className="h-4 w-4 text-status-success-fg" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-civic-navy">{summary.confirmedLeakCases}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {t.leakageIntelligence.kpi.escalated}: {summary.escalatedCases}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-muted">{t.leakageIntelligence.kpi.unresolvedConflicts}</span>
            <GitCompareArrows
              className={summary.unresolvedConflictCases > 0 ? 'h-4 w-4 text-status-danger-fg' : 'h-4 w-4 text-ink-muted'}
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 text-2xl font-semibold text-civic-navy">{summary.unresolvedConflictCases}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {overview.priorityVersion}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.kpi.estimatedExcessKl}
            </span>
            <Badge tone="provenance">
              {t.leakageIntelligence.calculationBases[summary.estimatedExcessBasis]}
            </Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-civic-navy">
            {summary.totalEstimatedExcessKl.toLocaleString(locale === 'ta' ? 'ta-IN' : 'en-IN')} kL
          </p>
          <p className="mt-1 text-xs text-ink-muted flex items-center gap-1">
            <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.leakageIntelligence.banners.modelEstimate}</span>
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.kpi.stage7ResidualKl}
            </span>
            <Badge tone="info">
              {t.leakageIntelligence.calculationBases[summary.stage7ResidualBasis]}
            </Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-civic-navy">
            {summary.latestStage7ResidualRealLossKl !== null
              ? `${summary.latestStage7ResidualRealLossKl.toLocaleString(locale === 'ta' ? 'ta-IN' : 'en-IN')} kL`
              : '—'}
          </p>
          <p className="mt-1 text-xs text-ink-muted flex items-center gap-1">
            <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.leakageIntelligence.banners.modelEstimate}</span>
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-civic-navy">
            {t.leakageIntelligence.common.topPriorityQueueTitle}
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="danger">
              {t.leakageIntelligence.severityBands.CRITICAL}: {summary.byPriorityBand.CRITICAL}
            </Badge>
            <Badge tone="warning">
              {t.leakageIntelligence.severityBands.HIGH}: {summary.byPriorityBand.HIGH}
            </Badge>
            <Badge tone="info">
              {t.leakageIntelligence.severityBands.MEDIUM}: {summary.byPriorityBand.MEDIUM}
            </Badge>
            <Badge tone="neutral">
              {t.leakageIntelligence.severityBands.LOW}: {summary.byPriorityBand.LOW}
            </Badge>
          </div>
        </div>

        {overview.topPriorityCases.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">
            {t.leakageIntelligence.table.noData}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-ink-muted">
                  <th className="py-2 pr-3 font-medium">{t.leakageIntelligence.table.priority}</th>
                  <th className="py-2 pr-3 font-medium">{t.leakageIntelligence.table.anomaly}</th>
                  <th className="py-2 pr-3 font-medium">{t.leakageIntelligence.table.zone}</th>
                  <th className="py-2 pr-3 font-medium">{t.leakageIntelligence.table.status}</th>
                  <th className="py-2 pr-3 font-medium">{t.leakageIntelligence.table.confidence}</th>
                  <th className="py-2 text-right font-medium">{t.leakageIntelligence.table.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {overview.topPriorityCases.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-hover">
                    <td className="py-2.5 pr-3 font-medium text-civic-navy whitespace-nowrap">
                      {item.priorityScore !== null ? item.priorityScore.toFixed(1) : '—'}{' '}
                      {item.priorityBand ? (
                        <Badge tone={bandTone(item.priorityBand)} className="ml-1">
                          {t.leakageIntelligence.severityBands[item.priorityBand]}
                        </Badge>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-primary whitespace-nowrap">
                      {t.leakageIntelligence.anomalyTypes[item.anomalyType]}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-secondary">
                      {item.zoneCode} — {locale === 'ta' ? item.zoneNameTa : item.zoneNameEn}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <Badge tone={item.isConfirmedLeak ? 'success' : item.hasUnresolvedConflict ? 'danger' : 'neutral'}>
                        {t.leakageIntelligence.anomalyStatuses[item.status]}
                      </Badge>
                      {item.hasUnresolvedConflict ? (
                        <AlertTriangle
                          className="ml-1 inline h-3.5 w-3.5 text-status-danger-fg"
                          aria-label={t.leakageIntelligence.kpi.unresolvedConflicts}
                        />
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-ink-secondary">
                      {item.confidenceScore !== null
                        ? `${item.confidenceScore.toFixed(0)} (${item.confidenceBand ? t.leakageIntelligence.severityBands[item.confidenceBand] : '—'})`
                        : '—'}
                    </td>
                    <td className="py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenCase(item.id)}
                      >
                        {t.leakageIntelligence.actions.openDossier}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

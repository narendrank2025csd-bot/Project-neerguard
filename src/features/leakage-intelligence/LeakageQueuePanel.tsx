import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  ANOMALY_STATUSES,
  DATA_ORIGINS,
  SEVERITY_LEVELS,
  type AnomalyStatus,
  type DataOrigin,
  type SeverityLevel,
  type SupportedLocale,
} from '../../../shared/enums.ts';
import type {
  LeakageOverviewDto,
  LeakageQueueResponseDto,
  LeakageSortField,
} from '../../../shared/leakage-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { LeakageFilterState } from './useLeakageIntelligence.ts';

function bandTone(band: string | null) {
  if (band === 'CRITICAL') return 'danger' as const;
  if (band === 'HIGH') return 'warning' as const;
  if (band === 'MEDIUM') return 'info' as const;
  return 'neutral' as const;
}

export interface LeakageQueuePanelProps {
  filters: LeakageFilterState;
  zones: LeakageOverviewDto['zones'];
  queue: LeakageQueueResponseDto;
  locale: SupportedLocale;
  t: Messages;
  onChangeFilters: (next: Partial<LeakageFilterState>) => void;
  onResetFilters: () => void;
  onOpenCase: (caseId: string) => void;
}

export function LeakageQueuePanel({
  filters,
  zones,
  queue,
  locale,
  t,
  onChangeFilters,
  onResetFilters,
  onOpenCase,
}: LeakageQueuePanelProps) {
  const { items, pagination } = queue;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <div className="relative">
            <label htmlFor="li-search" className="mb-1 block text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.filters.search}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-muted" aria-hidden="true" />
              <Input
                id="li-search"
                value={filters.search}
                onChange={(e) => onChangeFilters({ search: e.target.value, page: 1 })}
                placeholder={t.leakageIntelligence.filters.search}
                className="pl-8"
              />
            </div>
          </div>

          <div>
            <Select
              id="li-zone"
              label={t.leakageIntelligence.filters.zone}
              value={filters.zoneId || '__ALL__'}
              onValueChange={(v) => onChangeFilters({ zoneId: v === '__ALL__' ? '' : v, page: 1 })}
              options={[
                { value: '__ALL__', label: t.leakageIntelligence.filters.allZones },
                ...zones.map((z) => ({
                  value: z.zoneId,
                  label: `${z.zoneCode} — ${locale === 'ta' ? z.zoneNameTa : z.zoneNameEn}`,
                })),
              ]}
            />
          </div>

          <div>
            <Select
              id="li-status"
              label={t.leakageIntelligence.filters.status}
              value={filters.status || '__ALL__'}
              onValueChange={(v) =>
                onChangeFilters({ status: v === '__ALL__' ? '' : (v as AnomalyStatus), page: 1 })
              }
              options={[
                { value: '__ALL__', label: t.leakageIntelligence.filters.allStatuses },
                ...ANOMALY_STATUSES.map((s) => ({
                  value: s,
                  label: t.leakageIntelligence.anomalyStatuses[s],
                })),
              ]}
            />
          </div>

          <div>
            <Select
              id="li-priority"
              label={t.leakageIntelligence.filters.priorityBand}
              value={filters.priorityBand || '__ALL__'}
              onValueChange={(v) =>
                onChangeFilters({
                  priorityBand: v === '__ALL__' ? '' : (v as SeverityLevel),
                  page: 1,
                })
              }
              options={[
                { value: '__ALL__', label: t.leakageIntelligence.filters.allPriorities },
                ...SEVERITY_LEVELS.map((s) => ({
                  value: s,
                  label: t.leakageIntelligence.severityBands[s],
                })),
              ]}
            />
          </div>

          <div>
            <Select
              id="li-origin"
              label={t.leakageIntelligence.filters.origin}
              value={filters.dataOrigin || '__ALL__'}
              onValueChange={(v) =>
                onChangeFilters({ dataOrigin: v === '__ALL__' ? '' : (v as DataOrigin), page: 1 })
              }
              options={[
                { value: '__ALL__', label: t.leakageIntelligence.filters.allOrigins },
                ...DATA_ORIGINS.map((o) => ({ value: o, label: t.origins[o] })),
              ]}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
              <input
                type="checkbox"
                checked={filters.confirmedOnly}
                onChange={(e) => onChangeFilters({ confirmedOnly: e.target.checked, page: 1 })}
              />
              <span>{t.leakageIntelligence.filters.confirmedOnly}</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
              <input
                type="checkbox"
                checked={filters.hasConflictOnly}
                onChange={(e) => onChangeFilters({ hasConflictOnly: e.target.checked, page: 1 })}
              />
              <span>{t.leakageIntelligence.filters.hasConflictOnly}</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <Select
              id="li-sort"
              value={filters.sortBy}
              onValueChange={(v) =>
                onChangeFilters({ sortBy: v as LeakageSortField, page: 1 })
              }
              options={[
                { value: 'priorityScore', label: t.leakageIntelligence.table.priority },
                { value: 'estimatedExcessKl', label: t.leakageIntelligence.table.excessKl },
                { value: 'severity', label: t.leakageIntelligence.common.severity },
                { value: 'detectedAt', label: t.leakageIntelligence.common.detected },
              ]}
              className="w-40"
            />
            <Button size="sm" variant="outline" onClick={onResetFilters}>
              {t.leakageIntelligence.actions.resetFilters}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {items.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink-muted">
            {t.leakageIntelligence.table.noData}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.priority}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.confidence}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.anomaly}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.zone}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.status}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.topCause}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.excessKl}</th>
                  <th className="px-4 py-3 font-medium">{t.leakageIntelligence.table.inspection}</th>
                  <th className="px-4 py-3 text-right font-medium">{t.leakageIntelligence.table.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-hover">
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-civic-navy">
                      <div>{item.priorityScore !== null ? item.priorityScore.toFixed(1) : '—'}</div>
                      {item.priorityBand ? (
                        <Badge tone={bandTone(item.priorityBand)} className="mt-1">
                          {t.leakageIntelligence.severityBands[item.priorityBand]}
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                      {item.confidenceScore !== null ? (
                        <>
                          <div>{item.confidenceScore.toFixed(0)}</div>
                          <div className="text-[11px] text-ink-muted">
                            {item.confidenceBand
                              ? t.leakageIntelligence.severityBands[item.confidenceBand]
                              : '—'}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-ink-primary">
                        {t.leakageIntelligence.anomalyTypes[item.anomalyType]}
                      </div>
                      <div className="text-[11px] text-ink-muted">{t.origins[item.dataOrigin]}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink-primary">{item.zoneCode}</div>
                      <div className="text-[11px] text-ink-muted">
                        {item.meterCode ?? t.leakageIntelligence.common.zoneLevel}
                        {item.pipelineSegmentCode ? ` · ${item.pipelineSegmentCode}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={item.isConfirmedLeak ? 'success' : item.hasUnresolvedConflict ? 'danger' : 'neutral'}>
                        {t.leakageIntelligence.anomalyStatuses[item.status]}
                      </Badge>
                      {item.hasUnresolvedConflict ? (
                        <div className="mt-1 flex items-center gap-1 text-[11px] text-status-danger-fg">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {item.unresolvedConflictCount} {t.leakageIntelligence.common.conflictCount}
                          </span>
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                      {item.topCauseCategory
                        ? `${t.leakageIntelligence.causeCategories[item.topCauseCategory]} (${item.topCauseWeightPct?.toFixed(0) ?? 0}%)`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                      {item.estimatedExcessKl !== null ? (
                        <>
                          <div>{item.estimatedExcessKl.toFixed(1)} kL</div>
                          <div className="text-[10px] text-ink-muted">
                            {t.leakageIntelligence.calculationBases[item.estimatedExcessCalculationBasis]}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">
                      {item.activeInspectionCode ? (
                        <>
                          <div className="font-medium">{item.activeInspectionCode}</div>
                          <div className="text-[11px] text-ink-muted">
                            {item.activeInspectionStatus
                              ? t.leakageIntelligence.inspectionStatuses[item.activeInspectionStatus]
                              : '—'}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => onOpenCase(item.id)}>
                        {t.leakageIntelligence.actions.openDossier}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border-subtle px-4 py-3 text-xs text-ink-muted">
          <span>
            {t.leakageIntelligence.common.page} {pagination.page} / {pagination.totalPages} ({pagination.total})
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={pagination.page <= 1}
              onClick={() => onChangeFilters({ page: pagination.page - 1 })}
              leadingIcon={<ChevronLeft className="h-3.5 w-3.5" />}
            >
              {t.leakageIntelligence.common.prev}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onChangeFilters({ page: pagination.page + 1 })}
              trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}
            >
              {t.leakageIntelligence.common.next}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

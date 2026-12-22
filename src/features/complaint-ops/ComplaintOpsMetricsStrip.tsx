import type { ComplaintOpsMetricsDto } from '../../../shared/citizen-portal.ts';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface ComplaintOpsMetricsStripProps {
  metrics: ComplaintOpsMetricsDto | null;
  loading: boolean;
  t: Messages;
}

export function ComplaintOpsMetricsStrip({ metrics, loading, t }: ComplaintOpsMetricsStripProps) {
  const mt = t.complaintOps.metrics;
  const items: Array<{ label: string; value: number | undefined; toneClass?: string }> = [
    { label: mt.total, value: metrics?.total, toneClass: 'text-civic-navy' },
    { label: mt.new, value: metrics?.newCount, toneClass: 'text-status-warning-fg' },
    { label: mt.underReview, value: metrics?.underReviewCount, toneClass: 'text-ink-primary' },
    { label: mt.assigned, value: metrics?.assignedCount, toneClass: 'text-status-info-fg' },
    {
      label: mt.inInvestigation,
      value: metrics?.inInvestigationCount,
      toneClass: 'text-water-teal',
    },
    { label: mt.resolved, value: metrics?.resolvedCount, toneClass: 'text-status-success-fg' },
    {
      label: mt.overdue,
      value: metrics?.overdueCount,
      toneClass: metrics && metrics.overdueCount > 0 ? 'text-status-danger-fg' : 'text-ink-muted',
    },
  ];

  return (
    <section
      aria-label={t.complaintOps.title}
      className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7"
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-md border border-border-subtle bg-surface-card p-4"
        >
          <p className="text-[11px] font-medium text-ink-muted">{item.label}</p>
          {loading && !metrics ? (
            <Skeleton className="mt-2 h-7 w-12" />
          ) : (
            <p
              className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${item.toneClass ?? 'text-civic-navy'}`}
            >
              {item.value ?? '—'}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}

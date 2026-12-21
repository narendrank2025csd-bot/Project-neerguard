import { Card } from '../../components/ui/Card.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import { cn } from '../../components/ui/cn.ts';

export interface MetricCardProps {
  label: string;
  value?: string | number | null;
  unit?: string;
  basisLabel?: string;
  contextLabel?: string;
  loading?: boolean;
  emptyLabel?: string;
  className?: string;
}

/**
 * Reusable metric card foundation for Stage 6+ analytical modules.
 * Displays an honest empty indicator when no verified measurement is supplied.
 */
export function MetricCard({
  label,
  value,
  unit,
  basisLabel,
  contextLabel,
  loading = false,
  emptyLabel = '—',
  className,
}: MetricCardProps) {
  const hasValue = value !== undefined && value !== null && value !== '';

  return (
    <Card className={cn('p-5', className)}>
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <div className="mt-2 min-h-[2rem]">
        {loading ? (
          <Skeleton className="h-7 w-24" />
        ) : (
          <p className="font-mono text-2xl font-medium tracking-tight text-civic-navy tabular-nums">
            {hasValue ? value : emptyLabel}
            {hasValue && unit ? (
              <span className="ml-1.5 font-sans text-xs font-normal text-ink-muted">
                {unit}
              </span>
            ) : null}
          </p>
        )}
      </div>
      {basisLabel || contextLabel ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border-subtle pt-2.5 text-xs text-ink-muted">
          {basisLabel ? <span>{basisLabel}</span> : null}
          {basisLabel && contextLabel ? <span aria-hidden="true">·</span> : null}
          {contextLabel ? <span>{contextLabel}</span> : null}
        </div>
      ) : null}
    </Card>
  );
}

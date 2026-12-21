import { BarChart3 } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';

export interface ChartContainerProps {
  title: string;
  subtitle?: string;
  unitLabel?: string;
  originLabel?: string;
  actions?: ReactNode;
  loading?: boolean;
  error?: string | null;
  retryLabel?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  children?: ReactNode;
  className?: string;
}

export function ChartContainer({
  title,
  subtitle,
  unitLabel,
  originLabel,
  actions,
  loading = false,
  error = null,
  retryLabel,
  onRetry,
  emptyTitle = 'No chart data available',
  emptyDescription = 'Analytical visualisations will populate when verified datasets are connected.',
  children,
  className,
}: ChartContainerProps) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {subtitle ? <CardDescription>{subtitle}</CardDescription> : null}
          {unitLabel || originLabel ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
              {unitLabel ? <span>{unitLabel}</span> : null}
              {unitLabel && originLabel ? <span aria-hidden="true">·</span> : null}
              {originLabel ? <span>{originLabel}</span> : null}
            </div>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-56 w-full" label={title} />
        ) : error ? (
          <ErrorState
            title={title}
            description={error}
            retryLabel={retryLabel}
            onRetry={onRetry}
          />
        ) : children ? (
          children
        ) : (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            title={emptyTitle}
            description={emptyDescription}
            className="min-h-[14rem]"
          />
        )}
      </CardContent>
    </Card>
  );
}

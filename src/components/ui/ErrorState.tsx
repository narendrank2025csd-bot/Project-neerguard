import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button.tsx';
import { cn } from './cn.ts';

export interface ErrorStateProps {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title,
  description,
  retryLabel = 'Retry',
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-start justify-between gap-4 rounded-md border border-status-danger-border bg-status-danger-bg p-5 text-status-danger-fg',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-xs leading-relaxed">{description}</p>
        </div>
      </div>
      {onRetry ? (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          className="border-status-danger-border bg-surface-card text-status-danger-fg hover:bg-surface-hover"
        >
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

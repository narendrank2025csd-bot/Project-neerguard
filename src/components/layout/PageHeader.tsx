import type { ReactNode } from 'react';
import { cn } from '../ui/cn.ts';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  metadata?: readonly string[];
  actions?: ReactNode;
  className?: string;
}

/**
 * Consistent page header across operational modules.
 * Metadata is rendered as clean unboxed text separated by typographic dots.
 */
export function PageHeader({
  title,
  subtitle,
  metadata,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-start sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {metadata && metadata.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
            {metadata.map((entry, index) => (
              <span key={`${entry}-${index}`} className="inline-flex items-center gap-2">
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                <span>{entry}</span>
              </span>
            ))}
          </div>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight text-civic-navy sm:text-2xl">
          {title}
        </h1>
        {subtitle ? (
          <p className="max-w-3xl text-sm leading-relaxed text-ink-muted">
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

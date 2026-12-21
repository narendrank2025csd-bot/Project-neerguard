import type { HTMLAttributes } from 'react';
import { cn } from './cn.ts';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  label?: string;
}

/**
 * Accessible loading placeholder. Uses subtle surface tint animation that respects
 * prefers-reduced-motion via global CSS rules.
 */
export function Skeleton({ className, label, ...rest }: SkeletonProps) {
  return (
    <div
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('animate-pulse rounded-sm bg-surface-sunken', className)}
      {...rest}
    >
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={cn('h-3.5', index === lines - 1 ? 'w-2/3' : 'w-full')}
        />
      ))}
    </div>
  );
}

import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn.ts';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
}

/**
 * Single-elevation structural surface card with hairline border.
 * Avoid nesting Card inside Card; separate interior sections with whitespace or hairline dividers.
 */
export function Card({ children, padded = false, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-md border border-border-subtle bg-surface-card',
        padded ? 'p-5' : undefined,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('border-b border-border-subtle px-5 py-4', className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-sm font-semibold text-civic-navy', className)}
      {...rest}
    >
      {children}
    </h3>
  );
}

export function CardDescription({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('mt-1 text-xs leading-relaxed text-ink-muted', className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export function CardContent({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('p-5', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface-hover px-5 py-3',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

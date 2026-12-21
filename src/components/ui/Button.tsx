import { Slot } from '@radix-ui/react-slot';
import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  asChild?: boolean;
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-civic-navy text-ink-inverse border border-civic-navy hover:bg-civic-slate disabled:bg-border-strong disabled:border-border-strong disabled:text-ink-inverse',
  secondary:
    'bg-water-teal text-ink-inverse border border-water-teal hover:bg-water-teal-dark disabled:bg-border-strong disabled:border-border-strong disabled:text-ink-inverse',
  outline:
    'bg-surface-card text-ink-primary border border-border-default hover:bg-surface-hover hover:border-border-strong disabled:text-ink-disabled disabled:bg-surface-subtle',
  ghost:
    'bg-transparent text-ink-secondary border border-transparent hover:bg-surface-subtle hover:text-ink-primary disabled:text-ink-disabled',
  danger:
    'bg-status-danger-fg text-ink-inverse border border-status-danger-fg hover:opacity-90 disabled:bg-border-strong disabled:border-border-strong',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 py-1.5 text-xs gap-1.5',
  md: 'min-h-10 px-4 py-2 text-sm gap-2',
  lg: 'min-h-11 px-5 py-2.5 text-sm gap-2',
  icon: 'h-9 w-9 p-0 justify-center',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    asChild = false,
    loading = false,
    leadingIcon,
    trailingIcon,
    disabled,
    className,
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  const Component = asChild ? Slot : 'button';
  const isDisabled = disabled || loading;

  const baseClasses = cn(
    'inline-flex shrink-0 items-center justify-center rounded-sm font-medium text-center leading-snug sm:whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );

  if (asChild) {
    return (
      <Component ref={ref} className={baseClasses} {...rest}>
        {children}
      </Component>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={baseClasses}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        leadingIcon
      )}
      {children}
      {!loading ? trailingIcon : null}
    </button>
  );
});

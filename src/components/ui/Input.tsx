import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn.ts';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
  leadingIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, errorText, leadingIcon, id, className, required, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy = errorText ? errorId : helperText ? helperId : undefined;

  return (
    <div className="w-full space-y-1.5">
      {label ? (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-ink-secondary"
        >
          {label}
          {required ? (
            <span className="ml-0.5 text-status-danger-fg" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {leadingIcon ? (
          <span
            className="pointer-events-none absolute left-3 flex items-center text-ink-muted"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={Boolean(errorText) || undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-10 w-full rounded-sm border bg-surface-card text-sm text-ink-primary placeholder:text-ink-disabled transition-colors duration-150',
            'focus-visible:border-water-teal disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled',
            leadingIcon ? 'pl-9 pr-3' : 'px-3',
            errorText
              ? 'border-status-danger-fg'
              : 'border-border-default hover:border-border-strong',
            className,
          )}
          {...rest}
        />
      </div>
      {errorText ? (
        <p id={errorId} role="alert" className="text-xs text-status-danger-fg">
          {errorText}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-ink-muted">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});

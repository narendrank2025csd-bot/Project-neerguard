import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { useId } from 'react';
import { cn } from './cn.ts';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  placeholder?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  options: readonly SelectOption[];
  disabled?: boolean;
  helperText?: string;
  errorText?: string;
  id?: string;
  className?: string;
}

export function Select({
  label,
  placeholder,
  value,
  onValueChange,
  options,
  disabled = false,
  helperText,
  errorText,
  id,
  className,
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const helperId = `${triggerId}-helper`;
  const errorId = `${triggerId}-error`;
  const describedBy = errorText ? errorId : helperText ? helperId : undefined;

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {label ? (
        <label htmlFor={triggerId} className="block text-xs font-semibold text-ink-secondary">
          {label}
        </label>
      ) : null}
      <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-invalid={Boolean(errorText) || undefined}
          aria-describedby={describedBy}
          className={cn(
            'inline-flex h-10 w-full items-center justify-between gap-2 rounded-sm border bg-surface-card px-3 text-sm text-ink-primary transition-colors duration-150',
            'data-[placeholder]:text-ink-disabled disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled',
            errorText
              ? 'border-status-danger-fg'
              : 'border-border-default hover:border-border-strong',
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            className="z-50 max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-sm border border-border-default bg-surface-card shadow-popover"
          >
            <SelectPrimitive.Viewport className="p-1">
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={cn(
                    'relative flex cursor-pointer items-center rounded-xs py-2 pl-8 pr-3 text-sm text-ink-primary select-none',
                    'outline-none data-[highlighted]:bg-water-teal-soft data-[highlighted]:text-civic-navy',
                    'data-[disabled]:cursor-not-allowed data-[disabled]:text-ink-disabled',
                  )}
                >
                  <span className="absolute left-2 flex h-4 w-4 items-center justify-center">
                    <SelectPrimitive.ItemIndicator>
                      <Check className="h-3.5 w-3.5 text-water-teal" aria-hidden="true" />
                    </SelectPrimitive.ItemIndicator>
                  </span>
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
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
}

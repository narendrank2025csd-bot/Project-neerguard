import { RotateCcw, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../../components/ui/Button.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { cn } from '../../components/ui/cn.ts';

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  children?: ReactNode;
  onReset?: () => void;
  resetLabel?: string;
  className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Filter records…',
  searchLabel = 'Filter',
  children,
  onReset,
  resetLabel = 'Reset',
  className,
}: FilterBarProps) {
  return (
    <div
      role="search"
      aria-label={searchLabel}
      className={cn(
        'flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-card p-3 sm:flex-row sm:flex-wrap sm:items-end',
        className,
      )}
    >
      {onSearchChange ? (
        <div className="w-full sm:max-w-xs">
          <Input
            value={searchValue ?? ''}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            leadingIcon={<Search className="h-4 w-4" />}
          />
        </div>
      ) : null}
      {children ? (
        <div className="flex flex-1 flex-wrap items-end gap-3">{children}</div>
      ) : null}
      {onReset ? (
        <Button
          variant="outline"
          size="md"
          onClick={onReset}
          leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          {resetLabel}
        </Button>
      ) : null}
    </div>
  );
}

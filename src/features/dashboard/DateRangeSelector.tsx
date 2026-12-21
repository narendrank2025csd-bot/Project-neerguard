import { useId } from 'react';
import { cn } from '../../components/ui/cn.ts';

export interface DateRangeValue {
  startDate: string;
  endDate: string;
}

export interface DateRangePreset {
  id: string;
  label: string;
  range: DateRangeValue;
}

export interface DateRangeSelectorProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  startLabel?: string;
  endLabel?: string;
  presets?: readonly DateRangePreset[];
  presetsLabel?: string;
  activePresetId?: string | null;
  onSelectPreset?: (preset: DateRangePreset) => void;
  className?: string;
}

export function DateRangeSelector({
  value,
  onChange,
  startLabel = 'From',
  endLabel = 'To',
  presets,
  presetsLabel = 'Date range presets',
  activePresetId,
  onSelectPreset,
  className,
}: DateRangeSelectorProps) {
  const startId = useId();
  const endId = useId();

  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-3',
        className,
      )}
    >
      <div className="space-y-1">
        <label htmlFor={startId} className="block text-xs font-semibold text-ink-secondary">
          {startLabel}
        </label>
        <input
          id={startId}
          type="date"
          value={value.startDate}
          max={value.endDate || undefined}
          onChange={(event) => onChange({ ...value, startDate: event.target.value })}
          className="h-10 rounded-sm border border-border-default bg-surface-card px-3 font-mono text-xs text-ink-primary tabular-nums hover:border-border-strong"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={endId} className="block text-xs font-semibold text-ink-secondary">
          {endLabel}
        </label>
        <input
          id={endId}
          type="date"
          value={value.endDate}
          min={value.startDate || undefined}
          onChange={(event) => onChange({ ...value, endDate: event.target.value })}
          className="h-10 rounded-sm border border-border-default bg-surface-card px-3 font-mono text-xs text-ink-primary tabular-nums hover:border-border-strong"
        />
      </div>
      {presets && presets.length > 0 ? (
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-sm border border-border-default bg-surface-subtle p-0.5"
          role="group"
          aria-label={presetsLabel}
        >
          {presets.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  onChange(preset.range);
                  onSelectPreset?.(preset);
                }}
                className={cn(
                  'rounded-xs px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer',
                  isActive
                    ? 'bg-surface-card text-civic-navy shadow-card'
                    : 'text-ink-secondary hover:text-ink-primary',
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

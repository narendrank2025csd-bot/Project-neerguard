import { Globe } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { Messages } from '../../i18n/index.ts';
import { cn } from '../ui/cn.ts';

export interface LanguageSwitcherProps {
  locale: SupportedLocale;
  onChange: (locale: SupportedLocale) => void;
  t: Messages;
  variant?: 'light' | 'dark';
}

export function LanguageSwitcher({
  locale,
  onChange,
  t,
  variant = 'light',
}: LanguageSwitcherProps) {
  const isDark = variant === 'dark';

  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-sm border p-0.5',
        isDark
          ? 'border-civic-slate bg-civic-navy-dark'
          : 'border-border-default bg-surface-subtle',
      )}
      role="group"
      aria-label={t.language.label}
    >
      <Globe
        className={cn(
          'ml-1.5 mr-0.5 hidden h-3.5 w-3.5 shrink-0 sm:block',
          isDark ? 'text-ink-inverse-muted' : 'text-ink-muted',
        )}
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => onChange('en')}
        aria-pressed={locale === 'en'}
        className={cn(
          'rounded-xs px-1.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:px-2 cursor-pointer',
          locale === 'en'
            ? isDark
              ? 'bg-surface-card text-civic-navy'
              : 'bg-surface-card text-civic-navy shadow-card'
            : isDark
              ? 'text-ink-inverse-muted hover:text-ink-inverse'
              : 'text-ink-secondary hover:text-ink-primary',
        )}
      >
        {t.language.en}
      </button>
      <button
        type="button"
        onClick={() => onChange('ta')}
        aria-pressed={locale === 'ta'}
        className={cn(
          'rounded-xs px-1.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:px-2 cursor-pointer',
          locale === 'ta'
            ? isDark
              ? 'bg-surface-card text-civic-navy'
              : 'bg-surface-card text-civic-navy shadow-card'
            : isDark
              ? 'text-ink-inverse-muted hover:text-ink-inverse'
              : 'text-ink-secondary hover:text-ink-primary',
        )}
      >
        {t.language.ta}
      </button>
    </div>
  );
}

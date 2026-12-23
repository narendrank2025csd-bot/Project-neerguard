import { Menu, Search } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { Messages } from '../../i18n/index.ts';
import { NeerguardLogo } from '../brand/NeerguardLogo.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import { NotificationButton } from './NotificationButton.tsx';
import { UserMenu } from './UserMenu.tsx';

export interface TopbarProps {
  breadcrumbs: readonly BreadcrumbItem[];
  onOpenMobileMenu: () => void;
  locale: SupportedLocale;
  onLocaleChange: (locale: SupportedLocale) => void;
  profile: AuthenticatedUserDto;
  onLogout: () => void | Promise<void>;
  t: Messages;
}

/**
 * Operational application topbar containing mobile drawer trigger, breadcrumbs,
 * disabled coming-soon global search & notification foundations, language selector,
 * and authenticated user menu.
 */
export function Topbar({
  breadcrumbs,
  onOpenMobileMenu,
  locale,
  onLocaleChange,
  profile,
  onLogout,
  t,
}: TopbarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-[var(--ng-topbar-height)] shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface-card px-3 sm:gap-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={t.sidebar.openMenu}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-border-default bg-surface-card text-ink-primary hover:bg-surface-hover lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-civic-navy sm:hidden">
          <NeerguardLogo size="xs" variant="badge" />
          <span className="truncate">{t.brand.shortName}</span>
        </span>
        <Breadcrumbs
          items={breadcrumbs}
          ariaLabel={t.topbar.breadcrumbLabel}
          className="hidden sm:block"
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Tooltip content={t.topbar.searchComingSoon} side="bottom">
          <span className="hidden md:inline-flex">
            <button
              type="button"
              disabled
              aria-label={`${t.topbar.searchPlaceholder} — ${t.topbar.comingSoon}`}
              className="inline-flex h-9 w-48 items-center gap-2 rounded-sm border border-border-default bg-surface-subtle px-3 text-xs text-ink-disabled cursor-not-allowed"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.topbar.searchPlaceholder}</span>
            </button>
          </span>
        </Tooltip>

        <NotificationButton t={t} />
        <LanguageSwitcher locale={locale} onChange={onLocaleChange} t={t} variant="light" />
        <UserMenu profile={profile} t={t} onLogout={onLogout} />
      </div>
    </header>
  );
}

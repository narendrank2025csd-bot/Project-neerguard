import { AlertTriangle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AuthenticatedUserDto } from '../../shared/auth.ts';
import type { SupportedLocale } from '../../shared/enums.ts';
import type { Messages } from '../i18n/index.ts';
import {
  MainContent,
  Sidebar,
  Topbar,
  type BreadcrumbItem,
} from '../components/layout/index.ts';
import { getVisibleNavGroups } from './navigation.ts';
import { findRouteDefinition, type OperationalRouteId } from './route-config.ts';

export interface AppLayoutProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  onLocaleChange: (locale: SupportedLocale) => void;
  activeRoute: OperationalRouteId;
  onSelectRoute: (routeId: OperationalRouteId) => void;
  onLogout: () => void | Promise<void>;
  t: Messages;
  children: ReactNode;
}

/**
 * Authenticated operational application shell composing Sidebar, Topbar,
 * provenance disclosure bar, skip-to-content link, and MainContent viewport.
 */
export function AppLayout({
  profile,
  locale,
  onLocaleChange,
  activeRoute,
  onSelectRoute,
  onLogout,
  t,
  children,
}: AppLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navGroups = getVisibleNavGroups(profile.role);
  const routeDef = findRouteDefinition(activeRoute);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: t.brand.shortName },
    ...(routeDef
      ? [
          { label: t.sidebar.groups[routeDef.group] },
          { label: t.shell.modules[routeDef.labelKey] },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-screen bg-surface-canvas text-ink-primary">
      <a href="#main-content" className="skip-link">
        {t.accessibility.skipToContent}
      </a>

      <Sidebar
        groups={navGroups}
        activeRoute={activeRoute}
        onSelectRoute={onSelectRoute}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onMobileOpenChange={setMobileMenuOpen}
        t={t}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          breadcrumbs={breadcrumbs}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          locale={locale}
          onLocaleChange={onLocaleChange}
          profile={profile}
          onLogout={onLogout}
          t={t}
        />

        <div
          role="note"
          className="border-b border-provenance-border bg-provenance-bg px-4 py-2 text-xs text-provenance-ink sm:px-6 lg:px-8"
        >
          <div className="mx-auto flex max-w-[var(--ng-content-max-width)] items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t.notice.provenanceShort}</span>
          </div>
        </div>

        <MainContent>{children}</MainContent>
      </div>
    </div>
  );
}

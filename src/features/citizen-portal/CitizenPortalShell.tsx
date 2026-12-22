import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { LanguageSwitcher } from '../../components/layout/LanguageSwitcher.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import type { Messages } from '../../i18n/index.ts';
import { AnnouncementsView } from './AnnouncementsView.tsx';
import { CitizenHomeView } from './CitizenHomeView.tsx';
import { ReportProblemView } from './ReportProblemView.tsx';
import { TrackComplaintView } from './TrackComplaintView.tsx';
import { useCitizenPortal, type CitizenPortalTab } from './useCitizenPortal.ts';
import { WaterInfoView } from './WaterInfoView.tsx';

export interface CitizenPortalShellProps {
  locale: SupportedLocale;
  t: Messages;
  onLocaleChange: (locale: SupportedLocale) => void;
  onOpenSignIn: () => void;
  onOpenRegister: () => void;
  onOpenDesignSystem: () => void;
  onOpenArchitecture: () => void;
}

export function CitizenPortalShell({
  locale,
  t,
  onLocaleChange,
  onOpenSignIn,
  onOpenRegister,
  onOpenDesignSystem,
  onOpenArchitecture,
}: CitizenPortalShellProps) {
  const pt = t.portal;
  const [activeTab, setActiveTab] = useState<CitizenPortalTab>('home');
  const [trackedRef, setTrackedRef] = useState('');
  const portal = useCitizenPortal();

  const navItems: Array<{ id: CitizenPortalTab; label: string }> = [
    { id: 'home', label: pt.nav.home },
    { id: 'water_info', label: pt.nav.waterInfo },
    { id: 'report', label: pt.nav.report },
    { id: 'track', label: pt.nav.track },
    { id: 'announcements', label: pt.nav.announcements },
  ];

  const handleTrackReference = (reference: string) => {
    setTrackedRef(reference);
    setActiveTab('track');
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
      <a href="#main-content" className="skip-link">
        {t.accessibility.skipToContent}
      </a>

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 border-b border-civic-slate bg-civic-navy text-ink-inverse">
        <div className="mx-auto flex max-w-[var(--ng-content-max-width)] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-base font-semibold tracking-wide text-ink-inverse whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.brand.shortName}
          </button>

          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label={pt.nav.ariaLabel}
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`border-b-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'border-ink-inverse text-ink-inverse'
                      : 'border-transparent text-ink-inverse-muted hover:text-ink-inverse'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onOpenSignIn}
            className="rounded-sm bg-water-teal px-4 py-2 text-xs font-medium text-ink-inverse whitespace-nowrap shrink-0 transition-colors hover:bg-water-teal-dark cursor-pointer"
          >
            {pt.nav.officialSignIn}
          </button>
        </div>

        {/* Mobile navigation row */}
        <nav
          className="flex items-center gap-4 overflow-x-auto border-t border-civic-slate px-4 py-2 md:hidden"
          aria-label={pt.nav.ariaLabel}
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-ink-inverse underline underline-offset-4' : 'text-ink-inverse-muted'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Transparent demo disclosure & language switcher below header */}
      <div className="border-b border-provenance-border bg-provenance-bg px-4 py-2 text-provenance-ink sm:px-6">
        <div className="mx-auto flex max-w-[var(--ng-content-max-width)] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold">{pt.demoBanner.title}:</strong>{' '}
              {pt.demoBanner.body}
            </span>
          </div>
          <LanguageSwitcher locale={locale} onChange={onLocaleChange} t={t} />
        </div>
      </div>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[var(--ng-content-max-width)] flex-1 px-4 py-8 sm:px-6 focus:outline-none"
      >
        {portal.error && activeTab === 'home' ? (
          <ErrorState
            title={t.states.errorTitle}
            description={portal.error}
            retryLabel={t.states.retry}
            onRetry={() => void portal.refresh()}
          />
        ) : activeTab === 'home' ? (
          <CitizenHomeView
            overview={portal.overview}
            districts={portal.districts}
            announcements={portal.announcements}
            loading={portal.loading}
            locale={locale}
            t={t}
            onNavigate={setActiveTab}
          />
        ) : activeTab === 'water_info' ? (
          <WaterInfoView
            districts={portal.districts}
            loading={portal.loading}
            locale={locale}
            t={t}
          />
        ) : activeTab === 'report' ? (
          <ReportProblemView
            districts={portal.districts}
            locale={locale}
            t={t}
            onSubmit={portal.submitComplaint}
            onTrackReference={handleTrackReference}
          />
        ) : activeTab === 'track' ? (
          <TrackComplaintView
            initialReference={trackedRef}
            locale={locale}
            t={t}
            onTrack={portal.trackComplaint}
          />
        ) : (
          <AnnouncementsView
            announcements={portal.announcements}
            loading={portal.loading}
            locale={locale}
            t={t}
          />
        )}
      </main>

      <footer className="border-t border-border-default bg-surface-card text-xs text-ink-muted">
        <div className="mx-auto grid max-w-[var(--ng-content-max-width)] grid-cols-1 gap-8 px-4 py-8 sm:grid-cols-3 sm:px-6">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-civic-navy">{t.brand.name}</p>
            <p>{pt.footer.authority}</p>
            <p className="leading-relaxed">{pt.footer.demoDisclosure}</p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-civic-navy">{pt.footer.quickLinks}</p>
            <ul className="space-y-1.5">
              <li>
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="hover:text-civic-navy hover:underline cursor-pointer"
                >
                  {pt.nav.register}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenDesignSystem}
                  className="hover:text-civic-navy hover:underline cursor-pointer"
                >
                  {pt.nav.designSystem}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenArchitecture}
                  className="hover:text-civic-navy hover:underline cursor-pointer"
                >
                  {pt.nav.architecture}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-civic-navy">{pt.footer.helpline}</p>
            <p className="font-mono text-base font-semibold text-civic-navy tabular-nums">
              1800-425-0000
            </p>
            <p className="leading-relaxed">{pt.footer.helplineNote}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

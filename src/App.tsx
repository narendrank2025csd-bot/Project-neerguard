import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Droplets,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type { ApiSuccessResponse, ArchitectureStatusDto } from '../shared/api.ts';
import type { SupportedLocale } from '../shared/enums.ts';
import { LanguageSwitcher } from './components/layout/LanguageSwitcher.tsx';
import { PageHeader } from './components/layout/PageHeader.tsx';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  SkeletonText,
  TooltipProvider,
} from './components/ui/index.ts';
import { AuthProvider, useAuth } from './features/auth/auth-context.tsx';
import { LoginPage } from './features/auth/components/LoginPage.tsx';
import { ProtectedRoute } from './features/auth/components/ProtectedRoute.tsx';
import { RegisterPage } from './features/auth/components/RegisterPage.tsx';
import { RoleAwareShell } from './features/auth/components/RoleAwareShell.tsx';
import { CitizenPortalShell } from './features/citizen-portal/CitizenPortalShell.tsx';
import { DesignSystemPreview } from './features/dashboard/DesignSystemPreview.tsx';
import { StatusBadge } from './features/dashboard/StatusBadge.tsx';
import { getMessages } from './i18n/index.ts';
import { readLocalePreference, writeLocalePreference } from './lib/locale-preference.ts';

type StageKey =
  | 'architecture'
  | 'foundation'
  | 'database_seed'
  | 'auth_rbac'
  | 'app_shell'
  | 'command_centre'
  | 'water_intelligence'
  | 'leakage_intelligence'
  | 'geographic_intelligence'
  | 'maintenance'
  | 'predictive_analytics'
  | 'ai_assistant'
  | 'reports'
  | 'system_admin'
  | 'testing_security';

type PublicView = 'citizen_portal' | 'overview' | 'design_system' | 'login' | 'register';

function NeerguardWorkspace() {
  const [locale, setLocale] = useState<SupportedLocale>(() => readLocalePreference());
  const [view, setView] = useState<PublicView>('citizen_portal');
  const [architecture, setArchitecture] = useState<ArchitectureStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { firebaseUser, profile, logout } = useAuth();

  const t = getMessages(locale);

  const handleLocaleChange = useCallback((nextLocale: SupportedLocale) => {
    setLocale(nextLocale);
    writeLocalePreference(nextLocale);
  }, []);

  const fetchArchitecture = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/meta/architecture', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const body = (await response.json()) as ApiSuccessResponse<ArchitectureStatusDto>;
      setArchitecture(body.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchArchitecture();
  }, [fetchArchitecture]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const isAuthenticated = Boolean(firebaseUser);
  const isApprovedUser = Boolean(firebaseUser && profile && profile.status === 'APPROVED');

  // Approved authenticated users enter the full operational AppLayout shell directly.
  if (isApprovedUser && profile) {
    return (
      <ProtectedRoute
        t={t}
        fallbackUnauthenticated={<LoginPage t={t} onSwitchToRegister={() => setView('register')} />}
      >
        <RoleAwareShell
          t={t}
          profile={profile}
          locale={locale}
          onLocaleChange={handleLocaleChange}
          onLogout={logout}
        />
      </ProtectedRoute>
    );
  }

  // Unauthenticated visitors land directly on the Public Citizen Portal while retaining
  // direct access to Official Sign In, Registration, Design System, and Architecture views.
  if (!isAuthenticated && view === 'citizen_portal') {
    return (
      <CitizenPortalShell
        locale={locale}
        t={t}
        onLocaleChange={handleLocaleChange}
        onOpenSignIn={() => setView('login')}
        onOpenRegister={() => setView('register')}
        onOpenDesignSystem={() => setView('design_system')}
        onOpenArchitecture={() => setView('overview')}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-ink-primary">
      <a href="#main-content" className="skip-link">
        {t.accessibility.skipToContent}
      </a>

      <header className="border-b border-civic-slate bg-civic-navy text-ink-inverse">
        <div className="mx-auto flex max-w-[var(--ng-content-max-width)] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-water-teal text-ink-inverse">
              <Droplets className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-base font-semibold tracking-wide whitespace-nowrap">
                {t.brand.name}
              </span>
              <span className="hidden truncate text-xs text-ink-inverse-muted sm:block">
                {t.brand.subtitle}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isAuthenticated ? (
              <nav className="flex flex-wrap items-center gap-1" aria-label={t.nav.accountAriaLabel}>
                {(
                  [
                    { id: 'citizen_portal', label: t.portal.nav.home },
                    { id: 'overview', label: t.nav.foundationOverview },
                    { id: 'design_system', label: t.nav.designSystem },
                    { id: 'login', label: t.nav.signIn },
                    { id: 'register', label: t.nav.register },
                  ] as const
                ).map((item) => {
                  const active = view === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setView(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`rounded-sm px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        active
                          ? 'bg-water-teal text-ink-inverse'
                          : 'text-ink-inverse-muted hover:bg-civic-slate hover:text-ink-inverse'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            ) : (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-sm border border-civic-slate px-3 py-1.5 text-xs font-medium text-ink-inverse hover:bg-civic-slate cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t.nav.logout}
              </button>
            )}

            <LanguageSwitcher
              locale={locale}
              onChange={handleLocaleChange}
              t={t}
              variant="dark"
            />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[var(--ng-content-max-width)] flex-1 space-y-6 px-4 py-8 sm:px-6 focus:outline-none"
      >
        {view !== 'design_system' && (
          <section
            role="note"
            className="flex items-start gap-3 rounded-md border border-provenance-border bg-provenance-bg px-4 py-3 text-provenance-ink"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="text-xs leading-relaxed sm:text-sm">
              <p className="font-semibold">{t.notice.provenanceTitle}</p>
              <p className="mt-0.5">{t.notice.provenanceBody}</p>
            </div>
          </section>
        )}

        {isAuthenticated ? (
          <ProtectedRoute
            t={t}
            fallbackUnauthenticated={<LoginPage t={t} onSwitchToRegister={() => setView('register')} />}
          >
            <LoginPage t={t} onSwitchToRegister={() => setView('register')} />
          </ProtectedRoute>
        ) : view === 'design_system' ? (
          <DesignSystemPreview t={t} />
        ) : view === 'login' ? (
          <LoginPage t={t} onSwitchToRegister={() => setView('register')} />
        ) : view === 'register' ? (
          <RegisterPage t={t} locale={locale} onSwitchToLogin={() => setView('login')} />
        ) : loading ? (
          <Card>
            <CardHeader>
              <CardTitle>{t.states.loading}</CardTitle>
            </CardHeader>
            <CardContent>
              <SkeletonText lines={6} />
            </CardContent>
          </Card>
        ) : error ? (
          <ErrorState
            title={t.states.errorTitle}
            description={error}
            retryLabel={t.states.retry}
            onRetry={() => void fetchArchitecture()}
          />
        ) : architecture ? (
          <div className="space-y-6">
            <PageHeader
              title={t.brand.name}
              subtitle={t.brand.subtitle}
              metadata={[
                `v${architecture.version}`,
                `${t.shell.stagePrefix} ${String(architecture.currentStage).padStart(2, '0')}`,
              ]}
            />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t.sections.roadmap}</CardTitle>
                </CardHeader>
                <ol className="divide-y divide-border-subtle">
                  {architecture.stages.map((stage) => {
                    const label = t.stages.items[stage.key as StageKey];
                    const statusLabel = t.stages[stage.status];
                    const Icon =
                      stage.status === 'COMPLETED'
                        ? CheckCircle2
                        : stage.status === 'IN_PROGRESS'
                          ? Clock
                          : Circle;
                    const iconColor =
                      stage.status === 'COMPLETED'
                        ? 'text-status-success-fg'
                        : stage.status === 'IN_PROGRESS'
                          ? 'text-water-teal'
                          : 'text-ink-disabled';

                    return (
                      <li
                        key={stage.number}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                          <span className="w-6 shrink-0 font-mono text-xs font-medium text-ink-muted tabular-nums">
                            {String(stage.number).padStart(2, '0')}
                          </span>
                          <span className="min-w-0 break-words text-ink-primary">{label}</span>
                        </div>
                        <StatusBadge status={stage.status} label={statusLabel} />
                      </li>
                    );
                  })}
                </ol>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t.sections.architecture}</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
                      <dt className="text-ink-muted">{t.capabilities.database}</dt>
                      <dd className="font-medium text-ink-primary">
                        {architecture.capabilities.databaseConfigured
                          ? t.capabilities.configured
                          : t.capabilities.pending}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
                      <dt className="text-ink-muted">{t.capabilities.auth}</dt>
                      <dd className="font-medium text-ink-primary">
                        {architecture.capabilities.firebaseAuthConfigured
                          ? t.capabilities.configured
                          : t.capabilities.pending}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
                      <dt className="text-ink-muted">{t.capabilities.gemini}</dt>
                      <dd className="font-medium text-ink-primary">
                        {architecture.capabilities.geminiConfigured
                          ? t.capabilities.configured
                          : t.capabilities.pending}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">{t.capabilities.analytics}</dt>
                      <dd className="font-medium text-ink-primary">
                        {architecture.capabilities.analyticsEngineMode === 'TYPESCRIPT_LOCAL'
                          ? t.capabilities.tsLocal
                          : architecture.capabilities.analyticsEngineMode}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t.sections.provenanceTaxonomy}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-xs text-ink-muted">
                    {architecture.provenancePolicy.origins.map((origin) => (
                      <li key={origin} className="font-medium text-ink-primary">
                        {t.origins[origin]}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center gap-2 space-y-0">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-civic-navy" aria-hidden="true" />
                  <CardTitle>{t.sections.principles}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 text-xs leading-relaxed text-ink-muted">
                    <li>{t.principles.iwa}</li>
                    <li>{t.principles.rbac}</li>
                    <li>{t.principles.ai}</li>
                    <li>{t.principles.cost}</li>
                  </ul>
                </CardContent>
              </Card>
            </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <TooltipProvider>
      <AuthProvider>
        <NeerguardWorkspace />
      </AuthProvider>
    </TooltipProvider>
  );
}

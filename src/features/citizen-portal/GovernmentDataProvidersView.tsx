import { useEffect, useState } from 'react';
import { AlertTriangle, Database, ExternalLink } from 'lucide-react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type {
  GovernmentDataProvidersSummaryDto,
  ProviderVerificationStatus,
} from '../../../shared/government-data-providers.ts';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface GovernmentDataProvidersViewProps {
  locale: SupportedLocale;
  t: Messages;
}

function statusBadgeClass(status: ProviderVerificationStatus): string {
  switch (status) {
    case 'ACTIVE_OPEN_DATA':
      return 'border-status-success-fg/30 bg-status-success-bg text-status-success-fg';
    case 'PENDING_LIVE_VERIFICATION':
      return 'border-status-warning-fg/30 bg-status-warning-bg text-status-warning-fg';
    case 'RESTRICTED_MANUAL_ACCESS':
      return 'border-civic-slate/30 bg-surface-subtle text-civic-navy';
    case 'PENDING_OFFICIAL_INTEGRATION':
    default:
      return 'border-border-default bg-surface-subtle text-ink-secondary';
  }
}

export function GovernmentDataProvidersView({ locale, t }: GovernmentDataProvidersViewProps) {
  const gp = t.portal.dataProviders;
  const [summary, setSummary] = useState<GovernmentDataProvidersSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    void fetch('/api/v1/public/data-providers', {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (body as ApiSuccessResponse<GovernmentDataProvidersSummaryDto>).data;
      })
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : gp.errorFallback))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (error && !summary) {
    return (
      <ErrorState
        title={gp.errorTitle}
        description={error}
        retryLabel={t.states.retry}
        onRetry={load}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 border-b border-border-subtle pb-5">
        <p className="text-xs font-medium text-water-teal">{gp.kicker}</p>
        <h1 className="text-2xl font-semibold text-civic-navy sm:text-3xl">{gp.title}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">{gp.subtitle}</p>
      </div>

      <div className="flex items-start gap-2.5 rounded-md border border-border-default bg-surface-subtle px-4 py-3 text-xs leading-relaxed text-ink-secondary">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning-fg" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-civic-navy">{gp.bannerTitle}:</strong>{' '}
          {gp.bannerBody}
        </span>
      </div>

      {loading || !summary ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-md border border-border-subtle bg-surface-card p-4">
              <p className="text-xs text-ink-muted">{gp.kpiTotal}</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-civic-navy tabular-nums">
                {summary.totalProviders}
              </p>
            </div>
            <div className="rounded-md border border-border-subtle bg-surface-card p-4">
              <p className="text-xs text-ink-muted">{gp.kpiActiveOpen}</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-status-success-fg tabular-nums">
                {summary.activeOpenDataProviders}
              </p>
            </div>
            <div className="rounded-md border border-border-subtle bg-surface-card p-4">
              <p className="text-xs text-ink-muted">{gp.kpiPending}</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-status-warning-fg tabular-nums">
                {summary.pendingProviders}
              </p>
            </div>
            <div className="rounded-md border border-border-subtle bg-surface-card p-4">
              <p className="text-xs text-ink-muted">{gp.kpiGovDb}</p>
              <p className="mt-1 text-sm font-semibold text-ink-secondary">{gp.notConnected}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {summary.providers.map((p) => (
              <article
                key={p.id}
                className="flex flex-col justify-between space-y-4 rounded-md border border-border-default bg-surface-card p-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-water-teal">
                        <Database className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{gp.categories[p.category]}</span>
                      </p>
                      <h2 className="text-sm font-semibold text-civic-navy">
                        {locale === 'ta' ? p.providerNameTa : p.providerNameEn}
                      </h2>
                    </div>
                    <span
                      className={`inline-block rounded-sm border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${statusBadgeClass(p.verificationStatus)}`}
                    >
                      {gp.statuses[p.verificationStatus]}
                    </span>
                  </div>

                  <dl className="grid grid-cols-1 gap-2 border-t border-border-subtle pt-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] text-ink-muted">{gp.colSource}</dt>
                      <dd className="mt-0.5 font-medium text-civic-navy">
                        <a
                          href={p.officialSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-water-teal hover:underline"
                        >
                          {locale === 'ta' ? p.officialSourceNameTa : p.officialSourceNameEn}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-muted">{gp.colMethod}</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-ink-primary">
                        {p.integrationMethod}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-muted">{gp.colAuth}</dt>
                      <dd className="mt-0.5 text-ink-secondary">
                        {locale === 'ta'
                          ? p.authenticationRequirementTa
                          : p.authenticationRequirementEn}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-muted">{gp.colFrequency}</dt>
                      <dd className="mt-0.5 text-ink-secondary">
                        {locale === 'ta' ? p.updateFrequencyTa : p.updateFrequencyEn}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-ink-muted">{gp.colLicense}</dt>
                      <dd className="mt-0.5 text-ink-secondary">
                        {locale === 'ta' ? p.licenseTa : p.licenseEn}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-ink-muted">{gp.colCoverage}</dt>
                      <dd className="mt-0.5 text-ink-secondary">
                        {locale === 'ta' ? p.geographicCoverageTa : p.geographicCoverageEn}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-[11px] text-ink-muted">
                  <span>{locale === 'ta' ? p.notesTa : p.notesEn}</span>
                  <span className="font-mono whitespace-nowrap">
                    {gp.importHistoryLabel}: {p.importHistory.length}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

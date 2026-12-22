import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type { CitizenComplaintDto } from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';

const SAMPLE_REFERENCES = ['NG-TN-2026-1001', 'NG-TN-2026-1002', 'NG-TN-2026-1003'] as const;

export interface TrackComplaintViewProps {
  initialReference?: string;
  demoMode?: boolean;
  locale: SupportedLocale;
  t: Messages;
  onTrack: (reference: string) => Promise<CitizenComplaintDto | null>;
}

export function TrackComplaintView({
  initialReference = '',
  demoMode = false,
  locale,
  t,
  onTrack,
}: TrackComplaintViewProps) {
  const pt = t.portal;
  const [referenceInput, setReferenceInput] = useState(initialReference);
  const [result, setResult] = useState<CitizenComplaintDto | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLookup = useCallback(
    async (refValue: string) => {
      const cleaned = refValue.trim();
      if (!cleaned) return;
      setLoading(true);
      setNotFound(false);
      setError(null);
      try {
        const found = await onTrack(cleaned);
        if (!found) {
          setResult(null);
          setNotFound(true);
        } else {
          setResult(found);
        }
      } catch (err) {
        setResult(null);
        setError(err instanceof Error ? err.message : pt.track.notFoundBody);
      } finally {
        setLoading(false);
      }
    },
    [onTrack, pt.track.notFoundBody],
  );

  useEffect(() => {
    if (initialReference.trim()) {
      setReferenceInput(initialReference);
      void performLookup(initialReference);
    }
  }, [initialReference, performLookup]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void performLookup(referenceInput);
  };

  const formatDateTime = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString(locale === 'ta' ? 'ta-IN' : 'en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-2 border-b border-border-subtle pb-6">
        <h1 className="text-2xl font-semibold text-civic-navy">{pt.track.title}</h1>
        <p className="text-sm leading-relaxed text-ink-secondary">{pt.track.subtitle}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-md border border-border-subtle bg-surface-card p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label={pt.track.inputLabel}
              value={referenceInput}
              onChange={(e) => setReferenceInput(e.target.value)}
              placeholder={pt.track.inputPlaceholder}
              required
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={loading}
            leadingIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          >
            {loading ? pt.track.searching : pt.track.searchButton}
          </Button>
        </div>

        {demoMode ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>{pt.track.samplePrompt}</span>
            {SAMPLE_REFERENCES.map((ref) => (
            <button
              key={ref}
              type="button"
              onClick={() => {
                setReferenceInput(ref);
                void performLookup(ref);
              }}
              className="font-mono text-water-teal hover:underline cursor-pointer"
            >
              {ref}
              </button>
            ))}
          </div>
        ) : null}
      </form>

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <div
          role="alert"
          className="rounded-md border border-status-danger-border bg-status-danger-bg px-5 py-4 text-sm text-status-danger-fg"
        >
          {error}
        </div>
      ) : notFound ? (
        <EmptyState title={pt.track.notFoundTitle} description={pt.track.notFoundBody} />
      ) : result ? (
        <section className="space-y-6 rounded-md border border-border-subtle bg-surface-card p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
            <div>
              <p className="text-xs text-ink-muted">{pt.track.labelReference}</p>
              <h2 className="mt-1 font-mono text-xl font-semibold text-civic-navy tabular-nums">
                {result.referenceNumber}
              </h2>
            </div>
            <div className="text-right text-xs">
              <p className="text-ink-muted">{pt.categories[result.category]}</p>
              <p
                className={`mt-1 text-sm font-semibold ${
                  result.status === 'RESOLVED' || result.status === 'CLOSED'
                    ? 'text-status-success-fg'
                    : result.status === 'REJECTED'
                      ? 'text-status-danger-fg'
                      : result.status === 'INVESTIGATION_IN_PROGRESS' ||
                          result.status === 'ACTION_REQUIRED'
                        ? 'text-status-info-fg'
                        : 'text-status-warning-fg'
                }`}
              >
                {pt.statuses[result.status]}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-ink-muted">{pt.track.labelSubmitted}</dt>
              <dd className="mt-1 font-medium text-ink-primary tabular-nums">
                {formatDateTime(result.submittedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">{pt.track.labelDepartment}</dt>
              <dd className="mt-1 font-medium text-ink-primary">
                {locale === 'ta' ? result.assignedDepartmentTa : result.assignedDepartmentEn}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">{pt.track.labelDistrict}</dt>
              <dd className="mt-1 font-medium text-ink-primary">
                {locale === 'ta' ? result.districtNameTa : result.districtNameEn} ·{' '}
                {result.location}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">{pt.track.labelOrigin}</dt>
              <dd className="mt-1 font-mono text-ink-primary">{result.dataOrigin}</dd>
            </div>
            {result.attachmentName ? (
              <div className="sm:col-span-2">
                <dt className="text-ink-muted">{pt.track.labelAttachment}</dt>
                <dd className="mt-1 font-mono text-ink-primary">{result.attachmentName}</dd>
              </div>
            ) : null}
          </dl>

          <p className="border-t border-border-subtle pt-4 text-sm leading-relaxed text-ink-secondary">
            {result.description}
          </p>

          <div className="space-y-4 border-t border-border-subtle pt-5">
            <h3 className="text-sm font-semibold text-civic-navy">{pt.track.timelineTitle}</h3>
            <ol className="divide-y divide-border-subtle">
              {result.updates.map((upd) => (
                <li key={upd.id} className="space-y-1 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-muted">
                    <span className="font-semibold text-civic-navy">
                      {pt.milestones[upd.milestoneKey]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pt.statuses[upd.status]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTime(upd.updatedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {locale === 'ta' ? upd.actorDepartmentTa : upd.actorDepartmentEn}
                    </span>
                  </div>
                  <p className="text-sm text-ink-secondary">
                    {locale === 'ta' ? upd.noteTa : upd.noteEn}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      ) : null}
    </div>
  );
}

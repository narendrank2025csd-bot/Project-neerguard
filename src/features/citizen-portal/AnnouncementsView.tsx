import { useMemo, useState } from 'react';
import {
  ANNOUNCEMENT_CATEGORIES,
  type AnnouncementCategory,
  type PublicAnnouncementDto,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface AnnouncementsViewProps {
  announcements: readonly PublicAnnouncementDto[];
  loading: boolean;
  locale: SupportedLocale;
  t: Messages;
}

export function AnnouncementsView({
  announcements,
  loading,
  locale,
  t,
}: AnnouncementsViewProps) {
  const pt = t.portal;
  const [category, setCategory] = useState<'ALL' | AnnouncementCategory>('ALL');

  const filtered = useMemo(
    () =>
      category === 'ALL'
        ? announcements
        : announcements.filter((a) => a.category === category),
    [announcements, category],
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2 border-b border-border-subtle pb-6">
        <h1 className="text-2xl font-semibold text-civic-navy">{pt.announcements.title}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">
          {pt.announcements.subtitle}
        </p>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex flex-wrap items-center gap-1 rounded-sm border border-border-default bg-surface-subtle p-1 w-fit">
        <button
          type="button"
          onClick={() => setCategory('ALL')}
          className={`rounded-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
            category === 'ALL'
              ? 'bg-surface-card text-civic-navy shadow-card'
              : 'text-ink-muted hover:text-ink-primary'
          }`}
        >
          {pt.announcements.filterAll}
        </button>
        {ANNOUNCEMENT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              category === cat
                ? 'bg-surface-card text-civic-navy shadow-card'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {pt.announcementCategories[cat]}
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={pt.announcements.empty}
          description={
            announcements.length === 0
              ? pt.unavailableData.noAnnouncements
              : pt.announcements.subtitle
          }
        />
      ) : (
        <div className="divide-y divide-border-subtle border-y border-border-subtle bg-surface-card">
          {filtered.map((ann) => {
            const title = locale === 'ta' ? ann.titleTa : ann.titleEn;
            const summary = locale === 'ta' ? ann.summaryTa : ann.summaryEn;
            const districtLabel = ann.districtNameEn
              ? locale === 'ta'
                ? ann.districtNameTa
                : ann.districtNameEn
              : pt.announcements.statewide;
            const issuedBy = locale === 'ta' ? ann.issuedByTa : ann.issuedByEn;
            const windowLabel = locale === 'ta' ? ann.effectiveWindowTa : ann.effectiveWindowEn;
            const severityClass =
              ann.severity === 'URGENT'
                ? 'text-status-danger-fg font-semibold'
                : ann.severity === 'ADVISORY'
                  ? 'text-status-warning-fg font-semibold'
                  : 'text-status-info-fg font-medium';

            return (
              <article key={ann.id} className="space-y-2.5 p-6">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span className={severityClass}>{pt.announcementSeverities[ann.severity]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{pt.announcementCategories[ann.category]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{districtLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ann.dataOrigin}</span>
                </div>

                <h2 className="text-base font-semibold text-civic-navy">{title}</h2>
                <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">{summary}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-ink-muted">
                  <span>
                    {pt.announcements.window}:{' '}
                    <span className="font-medium text-ink-primary">{windowLabel}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {pt.announcements.issuedBy}:{' '}
                    <span className="font-medium text-ink-primary">{issuedBy}</span>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

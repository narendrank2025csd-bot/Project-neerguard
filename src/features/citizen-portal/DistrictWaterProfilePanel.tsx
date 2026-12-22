import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Droplets,
  ExternalLink,
  MapPin,
  Megaphone,
  Waves,
} from 'lucide-react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type { DistrictWaterProfileDto } from '../../../shared/government-data-providers.ts';
import { getAllAdminDistricts } from '../../../shared/tn-admin-directory.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface DistrictWaterProfilePanelProps {
  selectedDistrictCode: string;
  onSelectDistrictCode: (code: string) => void;
  locale: SupportedLocale;
  t: Messages;
  onViewOnMap?: (districtCode: string) => void;
  onReportIssue?: () => void;
}

export function DistrictWaterProfilePanel({
  selectedDistrictCode,
  onSelectDistrictCode,
  locale,
  t,
  onViewOnMap,
  onReportIssue,
}: DistrictWaterProfilePanelProps) {
  const dp = t.portal.districtProfile;
  const allDistricts = getAllAdminDistricts();
  const [profile, setProfile] = useState<DistrictWaterProfileDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedDistrictCode) {
      setProfile(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetch(`/api/v1/public/districts/${encodeURIComponent(selectedDistrictCode)}/profile`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            body && typeof body === 'object' && 'error' in body && body.error?.message
              ? String(body.error.message)
              : `HTTP ${res.status}`,
          );
        }
        return (body as ApiSuccessResponse<DistrictWaterProfileDto>).data;
      })
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : dp.errorFallback);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDistrictCode]);

  return (
    <section
      aria-label={dp.title}
      className="space-y-4 rounded-md border border-border-default bg-surface-card p-6"
    >
      <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-civic-navy">{dp.title}</h2>
          <p className="text-xs text-ink-muted">{dp.subtitle}</p>
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="neerguard-district-profile-select" className="sr-only">
            {dp.selectLabel}
          </label>
          <select
            id="neerguard-district-profile-select"
            value={selectedDistrictCode}
            onChange={(e) => onSelectDistrictCode(e.target.value)}
            className="w-full rounded-sm border border-border-default bg-surface-card px-3 py-2 text-xs text-civic-navy focus:border-water-teal focus:outline-none focus:ring-1 focus:ring-water-teal"
          >
            {allDistricts.map((d) => (
              <option key={d.code} value={d.code}>
                {locale === 'ta' ? `${d.nameTa} (${d.nameEn})` : `${d.nameEn} (${d.nameTa})`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-56 w-full" />
      ) : error ? (
        <div className="rounded-sm border border-status-danger-fg/30 bg-status-danger-bg px-4 py-3 text-xs text-status-danger-fg">
          {error}
        </div>
      ) : profile ? (
        <div className="space-y-5">
          {/* District Header */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-mono text-xs text-water-teal">{profile.district.code} · TN</p>
              <h3 className="text-xl font-semibold text-civic-navy">
                {profile.district.nameEn}{' '}
                <span className="font-normal text-ink-secondary">
                  ({profile.district.nameTa})
                </span>
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onViewOnMap && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onViewOnMap(profile.district.code)}
                  leadingIcon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {dp.viewOnMap}
                </Button>
              )}
              {onReportIssue && (
                <Button variant="primary" size="sm" onClick={onReportIssue}>
                  {dp.reportIssue}
                </Button>
              )}
            </div>
          </div>

          {/* Provenance Disclaimer */}
          {profile.dataOrigin === 'SYNTHETIC_DEMO' && (
            <div className="flex items-start gap-2 rounded-sm border border-provenance-border bg-provenance-bg px-3 py-2 text-xs text-provenance-ink">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{dp.demoNotice}</span>
            </div>
          )}

          {/* 3-Column Information Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Administrative Details */}
            <div className="space-y-2.5 rounded-sm border border-border-subtle bg-surface-subtle p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-civic-navy">
                <Building2 className="h-4 w-4 text-water-teal" aria-hidden="true" />
                <h4>{dp.adminTitle}</h4>
              </div>
              <div className="grid grid-cols-2 gap-2 tabular-nums">
                <div>
                  <span className="text-[11px] text-ink-muted">{dp.urbanLabel}</span>
                  <p className="font-mono text-sm font-semibold text-civic-navy">
                    {profile.administrativeDetails.urbanLocalBodiesCount}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-ink-muted">{dp.ruralLabel}</span>
                  <p className="font-mono text-sm font-semibold text-civic-navy">
                    {profile.administrativeDetails.ruralLocalBodiesCount}
                  </p>
                </div>
              </div>
              {profile.administrativeDetails.localBodies.length > 0 && (
                <ul className="space-y-1 border-t border-border-subtle pt-2 text-[11px] text-ink-secondary">
                  {profile.administrativeDetails.localBodies.map((lb) => (
                    <li key={lb.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{locale === 'ta' ? lb.nameTa : lb.nameEn}</span>
                      <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                        {lb.urbanRural}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-ink-muted">{dp.lowerTiersPending}</p>
            </div>

            {/* Water Resources & Reservoirs */}
            <div className="space-y-2.5 rounded-sm border border-border-subtle bg-surface-subtle p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-civic-navy">
                <Waves className="h-4 w-4 text-water-teal" aria-hidden="true" />
                <h4>{dp.resourcesTitle}</h4>
              </div>
              {profile.waterResources.reservoirsAndLakes.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-ink-muted">
                  {locale === 'ta'
                    ? profile.waterResources.sourceNoteTa
                    : profile.waterResources.sourceNoteEn}
                </p>
              ) : (
                <ul className="space-y-1.5 text-[11px]">
                  {profile.waterResources.reservoirsAndLakes.map((r) => (
                    <li
                      key={r.assetRef}
                      className="rounded-sm border border-border-subtle bg-surface-card p-2"
                    >
                      <p className="font-medium text-civic-navy">
                        {locale === 'ta' ? r.nameTa : r.nameEn}
                      </p>
                      <p className="font-mono text-[10px] text-ink-muted">
                        {r.assetRef}
                        {r.isSyntheticDemo ? ' · SYNTHETIC_DEMO' : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-border-subtle pt-2">
                <p className="text-[11px] font-semibold text-civic-navy">{dp.groundwaterTitle}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {dp.groundwaterPending}{' '}
                  <a
                    href={profile.groundwaterReports.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-water-teal hover:underline"
                  >
                    {profile.groundwaterReports.sourceOrg}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </p>
              </div>
            </div>

            {/* Supply Information & Infrastructure */}
            <div className="space-y-2.5 rounded-sm border border-border-subtle bg-surface-subtle p-4 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-civic-navy">
                <Droplets className="h-4 w-4 text-water-teal" aria-hidden="true" />
                <h4>{dp.supplyTitle}</h4>
              </div>
              {profile.supplyInformation.record ? (
                <div className="space-y-1 text-[11px] text-ink-secondary">
                  <p>
                    <strong className="text-civic-navy">{dp.supplySchedule}:</strong>{' '}
                    {locale === 'ta'
                      ? profile.supplyInformation.record.supplyScheduleTa
                      : profile.supplyInformation.record.supplyScheduleEn}
                  </p>
                  <p className="font-mono tabular-nums">
                    {profile.supplyInformation.record.dailySupplyMld ?? '—'} /{' '}
                    {profile.supplyInformation.record.targetSupplyMld ?? '—'} MLD
                  </p>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-ink-muted">{dp.supplyPending}</p>
              )}

              <div className="border-t border-border-subtle pt-2">
                <p className="text-[11px] font-semibold text-civic-navy">
                  {dp.infrastructureTitle} ({profile.infrastructure.totalCount})
                </p>
                {profile.infrastructure.items.length === 0 ? (
                  <p className="mt-0.5 text-[11px] text-ink-muted">{dp.infrastructurePending}</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-[11px] text-ink-secondary">
                    {profile.infrastructure.items.slice(0, 5).map((item) => (
                      <li key={item.assetRef} className="truncate">
                        • {locale === 'ta' ? item.nameTa : item.nameEn}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Relevant District Announcements */}
          <div className="space-y-2 border-t border-border-subtle pt-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-civic-navy">
              <Megaphone className="h-3.5 w-3.5 text-water-teal" aria-hidden="true" />
              <h4>{dp.announcementsTitle}</h4>
            </div>
            {profile.announcements.length === 0 ? (
              <p className="text-xs text-ink-muted">{dp.announcementsEmpty}</p>
            ) : (
              <ul className="divide-y divide-border-subtle rounded-sm border border-border-subtle bg-surface-subtle">
                {profile.announcements.map((ann) => (
                  <li key={ann.id} className="p-3 text-xs">
                    <p className="font-semibold text-civic-navy">
                      {locale === 'ta' ? ann.titleTa : ann.titleEn}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      {locale === 'ta' ? ann.summaryTa : ann.summaryEn}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

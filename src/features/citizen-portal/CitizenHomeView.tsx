import { ArrowRight, Droplets, FileText, Megaphone, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  PublicAnnouncementDto,
  PublicDistrictWaterDto,
  PublicWaterOverviewDto,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { CitizenPortalTab } from './useCitizenPortal.ts';

export interface CitizenHomeViewProps {
  overview: PublicWaterOverviewDto | null;
  districts: readonly PublicDistrictWaterDto[];
  announcements: readonly PublicAnnouncementDto[];
  loading: boolean;
  locale: SupportedLocale;
  t: Messages;
  onNavigate: (tab: CitizenPortalTab) => void;
}

export function CitizenHomeView({
  overview,
  districts,
  announcements,
  loading,
  locale,
  t,
  onNavigate,
}: CitizenHomeViewProps) {
  const pt = t.portal;

  const chartData = districts
    .filter((d) => d.dailySupplyMld !== null && d.targetSupplyMld !== null)
    .map((d) => ({
      name: locale === 'ta' ? d.nameTa : d.nameEn,
      supply: d.dailySupplyMld as number,
      target: d.targetSupplyMld as number,
    }));

  const services: Array<{
    id: CitizenPortalTab;
    title: string;
    desc: string;
    icon: typeof Droplets;
  }> = [
    {
      id: 'water_info',
      title: pt.home.serviceWaterTitle,
      desc: pt.home.serviceWaterDesc,
      icon: Droplets,
    },
    {
      id: 'report',
      title: pt.home.serviceReportTitle,
      desc: pt.home.serviceReportDesc,
      icon: FileText,
    },
    {
      id: 'track',
      title: pt.home.serviceTrackTitle,
      desc: pt.home.serviceTrackDesc,
      icon: Search,
    },
    {
      id: 'announcements',
      title: pt.home.serviceAnnounceTitle,
      desc: pt.home.serviceAnnounceDesc,
      icon: Megaphone,
    },
  ];

  const tips = [
    { title: pt.conservation.tip1Title, body: pt.conservation.tip1Body },
    { title: pt.conservation.tip2Title, body: pt.conservation.tip2Body },
    { title: pt.conservation.tip3Title, body: pt.conservation.tip3Body },
    { title: pt.conservation.tip4Title, body: pt.conservation.tip4Body },
  ];

  return (
    <div className="space-y-10">
      {/* Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 border-b border-border-subtle pb-10 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-6 lg:col-span-7">
          <div className="space-y-4">
            <p className="text-xs font-medium text-water-teal">{pt.home.kicker}</p>
            <h1 className="max-w-2xl text-[clamp(1.85rem,3.4vw,2.75rem)] font-semibold leading-[1.15] tracking-tight text-civic-navy">
              {pt.home.headline}
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
              {pt.home.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              variant="primary"
              size="lg"
              onClick={() => onNavigate('report')}
              trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            >
              {pt.home.primaryCta}
            </Button>
            <Button variant="outline" size="lg" onClick={() => onNavigate('track')}>
              {pt.home.secondaryCta}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => onNavigate('explorer_3d')}>
              {pt.home.openExplorerCta}
            </Button>
          </div>
        </div>

        {/* Regional Water Snapshot Card */}
        <div className="flex flex-col justify-between rounded-md border border-border-subtle bg-surface-card p-6 lg:col-span-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-civic-navy">{pt.home.overviewChartTitle}</h2>
            <p className="text-xs text-ink-muted">{pt.home.overviewChartSubtitle}</p>
          </div>

          <div className="mt-4 h-52 w-full">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-sm border border-dashed border-border-default bg-surface-subtle px-4 text-center text-xs text-ink-muted">
                {pt.unavailableData.noSupplyData}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#d6dfe6" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#52667a' }}
                    axisLine={{ stroke: '#c3cfd9' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#52667a' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#c3cfd9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="target"
                    name={pt.waterInfo.targetLegend}
                    fill="#c3cfd9"
                    radius={[2, 2, 0, 0]}
                  />
                  <Bar
                    dataKey="supply"
                    name={pt.waterInfo.actualLegend}
                    fill="#0b6e75"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-subtle pt-3 text-xs text-ink-muted tabular-nums">
            <span>
              {pt.home.districtsNormal}:{' '}
              <strong className="font-semibold text-status-success-fg">
                {overview?.normalDistricts ?? '—'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {pt.home.districtsLimited}:{' '}
              <strong className="font-semibold text-status-warning-fg">
                {overview?.limitedDistricts ?? '—'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {pt.home.districtsAlert}:{' '}
              <strong className="font-semibold text-status-danger-fg">
                {overview?.alertDistricts ?? '—'}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-border-subtle bg-surface-card p-5">
          <p className="text-xs text-ink-muted">{pt.home.kpiDistricts}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-civic-navy tabular-nums">
            {loading || !overview ? '—' : overview.totalDistricts}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {overview && overview.totalZones !== null
              ? `${overview.totalZones} ${pt.home.kpiActiveZones}`
              : pt.unavailableData.value}
          </p>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-card p-5">
          <p className="text-xs text-ink-muted">{pt.home.kpiSupply}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-civic-navy tabular-nums">
            {loading || !overview || overview.totalSupplyMld === null
              ? '—'
              : `${new Intl.NumberFormat('en-IN').format(overview.totalSupplyMld)} MLD`}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {overview && overview.averageAttainmentPct !== null
              ? `${overview.averageAttainmentPct}% ${pt.home.kpiTargetNote}`
              : pt.unavailableData.value}
          </p>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-card p-5">
          <p className="text-xs text-ink-muted">{pt.home.kpiAnnouncements}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-civic-navy tabular-nums">
            {loading || !overview ? '—' : overview.activeAnnouncements}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {overview?.persistenceMode === 'IN_MEMORY_DEMO'
              ? 'SYNTHETIC_DEMO'
              : pt.unavailableData.sourceLabel}
          </p>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-card p-5">
          <p className="text-xs text-ink-muted">{pt.home.kpiOpenComplaints}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-civic-navy tabular-nums">
            {loading || !overview ? '—' : overview.openComplaints}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {overview ? `${overview.resolvedComplaints} ${pt.statuses.RESOLVED}` : '—'}
          </p>
        </div>
      </section>

      {/* Quick Access to Citizen Services */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-civic-navy">{pt.home.servicesTitle}</h2>
          <p className="text-sm text-ink-muted">{pt.home.servicesSubtitle}</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((service) => {
            const Icon = service.icon;
            return (
              <button
                key={service.id}
                type="button"
                onClick={() => onNavigate(service.id)}
                className="group flex flex-col justify-between rounded-md border border-border-subtle bg-surface-card p-5 text-left transition-colors duration-150 hover:border-water-teal hover:bg-surface-hover cursor-pointer"
              >
                <div className="space-y-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-water-teal-soft text-water-teal">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-civic-navy">{service.title}</h3>
                  <p className="text-xs leading-relaxed text-ink-secondary">{service.desc}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-water-teal">
                  {pt.home.openService}
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Announcements + Conservation Split */}
      <section className="grid grid-cols-1 gap-8 border-t border-border-subtle pt-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-civic-navy">
                {pt.home.latestAnnouncementsTitle}
              </h2>
              <p className="text-sm text-ink-muted">{pt.home.latestAnnouncementsSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-medium text-water-teal hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {pt.home.viewAllAnnouncements}
            </button>
          </div>

          <div className="divide-y divide-border-subtle border-y border-border-subtle bg-surface-card">
            {loading ? (
              <div className="p-5">
                <Skeleton className="h-24 w-full" />
              </div>
            ) : announcements.length === 0 ? (
              <div className="p-5 text-xs text-ink-muted">{pt.unavailableData.noAnnouncements}</div>
            ) : (
              announcements.slice(0, 3).map((ann) => {
                const title = locale === 'ta' ? ann.titleTa : ann.titleEn;
                const summary = locale === 'ta' ? ann.summaryTa : ann.summaryEn;
                const districtLabel = ann.districtNameEn
                  ? locale === 'ta'
                    ? ann.districtNameTa
                    : ann.districtNameEn
                  : pt.announcements.statewide;
                const severityClass =
                  ann.severity === 'URGENT'
                    ? 'text-status-danger-fg font-semibold'
                    : ann.severity === 'ADVISORY'
                      ? 'text-status-warning-fg font-semibold'
                      : 'text-status-info-fg font-medium';

                return (
                  <article key={ann.id} className="p-5 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                      <span className={severityClass}>
                        {pt.announcementSeverities[ann.severity]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{pt.announcementCategories[ann.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{districtLabel}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-civic-navy">{title}</h3>
                    <p className="text-xs leading-relaxed text-ink-secondary">{summary}</p>
                  </article>
                );
              })
            )}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-civic-navy">{pt.home.conservationTitle}</h2>
            <p className="text-sm text-ink-muted">{pt.home.conservationSubtitle}</p>
          </div>
          <ol className="divide-y divide-border-subtle border-y border-border-subtle bg-surface-card">
            {tips.map((tip, idx) => (
              <li key={tip.title} className="p-4 space-y-1">
                <h3 className="text-sm font-semibold text-civic-navy">
                  {String(idx + 1).padStart(2, '0')}. {tip.title}
                </h3>
                <p className="text-xs leading-relaxed text-ink-secondary">{tip.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintPriority,
  type ComplaintStatus,
  type InternalComplaintDto,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import { ComplaintDetailPanel } from './ComplaintDetailPanel.tsx';
import { ComplaintOpsMetricsStrip } from './ComplaintOpsMetricsStrip.tsx';
import { ComplaintPriorityIndicator, ComplaintStatusBadge } from './ComplaintStatusBadge.tsx';
import { useComplaintOps, type ComplaintOpsFilterState } from './useComplaintOps.ts';

const DEFAULT_FILTERS: ComplaintOpsFilterState = {
  search: '',
  districtCode: '',
  category: '',
  status: '',
  priority: '',
  assignedDepartment: '',
  fromDate: '',
  toDate: '',
};

export interface ComplaintOperationsViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
}

export function ComplaintOperationsView({ profile, locale, t }: ComplaintOperationsViewProps) {
  const ct = t.complaintOps;
  const [filters, setFilters] = useState<ComplaintOpsFilterState>(DEFAULT_FILTERS);
  const [selectedRef, setSelectedRef] = useState<string | null>(null);

  const {
    data,
    departments,
    loading,
    errorCode,
    errorMessage,
    refresh,
    transitionComplaint,
    assignComplaint,
    recordInvestigation,
    recordCorrectiveAction,
    verifyCorrectiveAction,
  } = useComplaintOps(filters);

  const items = data?.items ?? [];

  useEffect(() => {
    if (items.length > 0 && (!selectedRef || !items.some((i) => i.referenceNumber === selectedRef))) {
      setSelectedRef(items[0].referenceNumber);
    }
  }, [items, selectedRef]);

  const selectedComplaint: InternalComplaintDto | null =
    items.find((i) => i.referenceNumber === selectedRef) ?? null;

  const districtOptions = [
    { value: '', label: ct.filters.allDistricts },
    { value: 'TN-CHE', label: locale === 'ta' ? 'சென்னை (TN-CHE)' : 'Chennai (TN-CHE)' },
    { value: 'TN-CBE', label: locale === 'ta' ? 'கோயம்புத்தூர் (TN-CBE)' : 'Coimbatore (TN-CBE)' },
    { value: 'TN-MDU', label: locale === 'ta' ? 'மதுரை (TN-MDU)' : 'Madurai (TN-MDU)' },
    { value: 'TN-TRY', label: locale === 'ta' ? 'திருச்சிராப்பள்ளி (TN-TRY)' : 'Tiruchirappalli (TN-TRY)' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-civic-navy">{ct.title}</h1>
          <p className="max-w-3xl text-sm text-ink-secondary">{ct.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFilters(DEFAULT_FILTERS)}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {ct.resetFilters}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            loading={loading}
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {ct.refresh}
          </Button>
        </div>
      </header>

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-provenance-border bg-provenance-bg px-4 py-2.5 text-xs text-provenance-ink"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{ct.demoBanner}</span>
      </div>

      <ComplaintOpsMetricsStrip metrics={data?.metrics ?? null} loading={loading} t={t} />

      {/* Filter Bar */}
      <section className="rounded-md border border-border-subtle bg-surface-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={ct.filters.searchLabel}
            value={filters.search}
            onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
            placeholder={ct.filters.searchPlaceholder}
          />
          <Select
            label={ct.filters.district}
            value={filters.districtCode}
            onValueChange={(v) => setFilters((p) => ({ ...p, districtCode: v }))}
            options={districtOptions}
          />
          <Select
            label={ct.filters.category}
            value={filters.category}
            onValueChange={(v) =>
              setFilters((p) => ({ ...p, category: v as ComplaintCategory | '' }))
            }
            options={[
              { value: '', label: ct.filters.allCategories },
              ...COMPLAINT_CATEGORIES.map((c) => ({ value: c, label: t.portal.categories[c] })),
            ]}
          />
          <Select
            label={ct.filters.status}
            value={filters.status}
            onValueChange={(v) => setFilters((p) => ({ ...p, status: v as ComplaintStatus | '' }))}
            options={[
              { value: '', label: ct.filters.allStatuses },
              ...COMPLAINT_STATUSES.map((s) => ({ value: s, label: t.portal.statuses[s] })),
            ]}
          />
          <Select
            label={ct.filters.priority}
            value={filters.priority}
            onValueChange={(v) =>
              setFilters((p) => ({ ...p, priority: v as ComplaintPriority | '' }))
            }
            options={[
              { value: '', label: ct.filters.allPriorities },
              ...COMPLAINT_PRIORITIES.map((pr) => ({ value: pr, label: ct.priorities[pr] })),
            ]}
          />
          <Select
            label={ct.filters.department}
            value={filters.assignedDepartment}
            onValueChange={(v) => setFilters((p) => ({ ...p, assignedDepartment: v }))}
            options={[
              { value: '', label: ct.filters.allDepartments },
              ...departments.map((d) => ({
                value: d.code,
                label: locale === 'ta' ? d.nameTa : d.nameEn,
              })),
            ]}
          />
          <Input
            type="date"
            label={ct.filters.fromDate}
            value={filters.fromDate}
            onChange={(e) => setFilters((p) => ({ ...p, fromDate: e.target.value }))}
          />
          <Input
            type="date"
            label={ct.filters.toDate}
            value={filters.toDate}
            onChange={(e) => setFilters((p) => ({ ...p, toDate: e.target.value }))}
          />
        </div>
      </section>

      {errorCode ? (
        <ErrorState
          title={ct.title}
          description={errorMessage ?? 'Unable to load complaints.'}
          retryLabel={t.states.retry}
          onRetry={refresh}
        />
      ) : loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : items.length === 0 ? (
        <EmptyState title={ct.table.emptyTitle} description={ct.table.emptyBody} />
      ) : (
        <div className="space-y-5">
          {/* Complaint Table */}
          <div className="overflow-x-auto rounded-md border border-border-subtle bg-surface-card">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-default bg-surface-subtle text-ink-secondary">
                  <th className="px-4 py-3 font-semibold">{ct.table.colRef}</th>
                  <th className="px-4 py-3 font-semibold">{ct.table.colCategory}</th>
                  <th className="px-4 py-3 font-semibold">{ct.table.colDistrict}</th>
                  <th className="px-4 py-3 font-semibold">{ct.table.colPriority}</th>
                  <th className="px-4 py-3 font-semibold">{ct.table.colStatus}</th>
                  <th className="px-4 py-3 font-semibold">{ct.table.colDepartment}</th>
                  <th className="px-4 py-3 text-right font-semibold">{ct.table.colDue}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {items.map((row) => {
                  const selected = row.referenceNumber === selectedRef;
                  return (
                    <tr
                      key={row.referenceNumber}
                      onClick={() => setSelectedRef(row.referenceNumber)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-water-teal-soft' : 'hover:bg-surface-hover'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-civic-navy tabular-nums whitespace-nowrap">
                        {row.referenceNumber}
                      </td>
                      <td className="px-4 py-3 text-ink-primary whitespace-nowrap">
                        {t.portal.categories[row.category]}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink-primary">
                          {locale === 'ta' ? row.districtNameTa : row.districtNameEn}
                        </div>
                        <div className="text-ink-muted truncate max-w-[200px]">{row.location}</div>
                      </td>
                      <td className="px-4 py-3">
                        <ComplaintPriorityIndicator priority={row.priority} t={t} />
                      </td>
                      <td className="px-4 py-3">
                        <ComplaintStatusBadge status={row.status} t={t} />
                      </td>
                      <td className="px-4 py-3 text-ink-secondary max-w-[200px] truncate">
                        {locale === 'ta' ? row.assignedDepartmentTa : row.assignedDepartmentEn}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.isOverdue ? 'font-semibold text-status-danger-fg' : 'text-ink-muted'
                          }
                        >
                          {row.dueAt.slice(0, 10)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedComplaint ? (
            <ComplaintDetailPanel
              key={`${selectedComplaint.referenceNumber}-${selectedComplaint.rowVersion}`}
              complaint={selectedComplaint}
              departments={departments}
              actorUserId={profile.id}
              actorRole={profile.role}
              locale={locale}
              t={t}
              onUpdated={(updated) => setSelectedRef(updated.referenceNumber)}
              onRefreshList={refresh}
              onTransition={transitionComplaint}
              onAssign={assignComplaint}
              onRecordInvestigation={recordInvestigation}
              onRecordAction={recordCorrectiveAction}
              onVerifyAction={verifyCorrectiveAction}
            />
          ) : (
            <p className="text-xs text-ink-muted">{ct.detail.selectPrompt}</p>
          )}
        </div>
      )}
    </div>
  );
}

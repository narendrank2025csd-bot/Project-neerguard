import { useCallback, useState } from 'react';
import { RefreshCw, ScanSearch, ShieldCheck, Upload } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type { AnomalyStatus, LossCauseCategory, SupportedLocale } from '../../../shared/enums.ts';
import type { LeakageCaseDossierDto } from '../../../shared/leakage-intelligence.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import { LeakageCaseDrawer } from './LeakageCaseDrawer.tsx';
import { LeakageOverviewPanel } from './LeakageOverviewPanel.tsx';
import { LeakageQueuePanel } from './LeakageQueuePanel.tsx';
import {
  DEFAULT_LEAKAGE_FILTERS,
  useLeakageIntelligence,
  type LeakageFilterState,
} from './useLeakageIntelligence.ts';

export interface LeakageIntelligenceViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
}

export function LeakageIntelligenceView({
  profile,
  locale,
  t,
}: LeakageIntelligenceViewProps) {
  const [tab, setTab] = useState<'overview' | 'queue'>('overview');
  const [filters, setFilters] = useState<LeakageFilterState>(DEFAULT_LEAKAGE_FILTERS);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossier, setDossier] = useState<LeakageCaseDossierDto | null>(null);

  const canTriage = hasPermission(profile.role, PERMISSIONS.LEAKAGE_TRIAGE);
  const canEscalate =
    canTriage && hasPermission(profile.role, PERMISSIONS.INSPECTIONS_ASSIGN);

  const li = useLeakageIntelligence(filters);

  const updateFilters = useCallback((patch: Partial<LeakageFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const openCase = useCallback(
    async (caseId: string) => {
      setDrawerOpen(true);
      setDossierLoading(true);
      setDossier(null);
      try {
        const loaded = await li.loadDossier(caseId);
        setDossier(loaded);
      } catch (err) {
        setActionMsg(err instanceof Error ? err.message : t.leakageIntelligence.errors.loadTitle);
        setDrawerOpen(false);
      } finally {
        setDossierLoading(false);
      }
    },
    [li, t.leakageIntelligence.errors.loadTitle],
  );

  const handleIngest = async () => {
    if (!li.overview || li.overview.zones.length === 0) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const res = await li.ingestSignals({
        zoneIds: li.overview.zones.map((z) => z.zoneId).slice(0, 25),
        periodStart: start,
        periodEnd: end,
      });
      setActionMsg(
        t.leakageIntelligence.messages.ingestSuccess
          .replace('{inserted}', String(res.insertedCount))
          .replace('{skipped}', String(res.skippedDuplicateCount))
          .replace('{excluded}', String(res.excludedFlowDecreaseCount)),
      );
      li.refresh();
    } catch (err) {
      setActionMsg(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.ingestFailed,
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleRecompute = async () => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      const res = await li.recomputePriority({});
      setActionMsg(
        t.leakageIntelligence.messages.recomputeSuccess
          .replace('{count}', String(res.recomputedCount))
          .replace('{version}', res.priorityVersion)
          .replace('{skipped}', String(res.skippedCount)),
      );
      li.refresh();
    } catch (err) {
      setActionMsg(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.recomputeFailed,
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleReconcile = async () => {
    setActionBusy(true);
    setActionMsg(null);
    try {
      const res = await li.reconcileConflicts();
      setActionMsg(
        t.leakageIntelligence.messages.reconcileSuccess
          .replace('{scanned}', String(res.scannedConfirmedCases))
          .replace('{contested}', String(res.contestedCases))
          .replace('{logged}', String(res.newConflictEventsLogged)),
      );
      li.refresh();
    } catch (err) {
      setActionMsg(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.reconcileFailed,
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleTriage = async (payload: {
    targetStatus: AnomalyStatus;
    note?: string;
    confirmedObservationId?: string;
  }) => {
    if (!dossier) return;
    const updated = await li.triageCase(dossier.caseItem.id, {
      ...payload,
      expectedRowVersion: dossier.caseItem.rowVersion,
    });
    setDossier(updated);
    li.refresh();
  };

  const handleSaveAssessments = async (
    items: { causeCategory: LossCauseCategory; estimatedCauseWeightPct: number; evidenceSummary: string }[],
  ) => {
    if (!dossier) return;
    const updated = await li.updateAssessments(dossier.caseItem.id, {
      expectedRowVersion: dossier.caseItem.rowVersion,
      items,
    });
    setDossier(updated);
    li.refresh();
  };

  const handleEscalate = async (payload: { title: string; description?: string }) => {
    if (!dossier) return;
    const updated = await li.escalateCase(dossier.caseItem.id, {
      expectedRowVersion: dossier.caseItem.rowVersion,
      title: payload.title,
      description: payload.description,
    });
    setDossier(updated);
    li.refresh();
  };

  const handleReaffirm = async (
    confirmationAuditId: string,
    conflictKeysResolved: string[],
    rationale: string,
  ) => {
    if (!dossier) return;
    const updated = await li.reaffirmConfirmation(dossier.caseItem.id, {
      expectedRowVersion: dossier.caseItem.rowVersion,
      confirmationAuditId,
      conflictKeysResolved,
      rationale,
    });
    setDossier(updated);
    li.refresh();
  };

  const handleOverturn = async (
    confirmationAuditId: string,
    conflictKeysResolved: string[],
    rationale: string,
  ) => {
    if (!dossier) return;
    const updated = await li.overturnConfirmation(dossier.caseItem.id, {
      expectedRowVersion: dossier.caseItem.rowVersion,
      confirmationAuditId,
      conflictKeysResolved,
      targetStatus: 'UNDER_REVIEW',
      rationale,
    });
    setDossier(updated);
    li.refresh();
  };

  return (
    <section aria-label={t.leakageIntelligence.title} className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-civic-navy">{t.leakageIntelligence.title}</h1>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">
            {t.leakageIntelligence.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={li.refresh}
          >
            {t.leakageIntelligence.actions.refresh}
          </Button>
          {canTriage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                loading={actionBusy}
                leadingIcon={<Upload className="h-3.5 w-3.5" />}
                onClick={handleIngest}
              >
                {t.leakageIntelligence.actions.ingestSignals}
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={actionBusy}
                leadingIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                onClick={handleRecompute}
              >
                {t.leakageIntelligence.actions.recomputePriority}
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={actionBusy}
                leadingIcon={<ScanSearch className="h-3.5 w-3.5" />}
                onClick={handleReconcile}
              >
                {t.leakageIntelligence.actions.reconcileConflicts}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {!canTriage ? (
        <div className="rounded-sm border border-border-default bg-surface-subtle px-4 py-2.5 text-xs text-ink-secondary">
          {t.leakageIntelligence.banners.readOnly}
        </div>
      ) : null}

      {li.overview?.provenance.hasSyntheticData ? (
        <div className="rounded-sm border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-xs text-status-warning-fg">
          {t.leakageIntelligence.banners.synthetic}
        </div>
      ) : null}

      {actionMsg ? (
        <div
          role="status"
          className="rounded-sm border border-border-default bg-surface-subtle px-4 py-2.5 text-xs text-ink-primary"
        >
          {actionMsg}
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-b border-border-default">
        <button
          type="button"
          onClick={() => setTab('overview')}
          className={`border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'overview'
              ? 'border-civic-navy text-civic-navy'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          {t.leakageIntelligence.tabs.overview}
        </button>
        <button
          type="button"
          onClick={() => setTab('queue')}
          className={`border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
            tab === 'queue'
              ? 'border-civic-navy text-civic-navy'
              : 'border-transparent text-ink-muted hover:text-ink-primary'
          }`}
        >
          {t.leakageIntelligence.tabs.queue}
        </button>
      </div>

      {li.errorCode === 'DATABASE_NOT_CONFIGURED' ? (
        <EmptyState
          title={t.leakageIntelligence.dbUnavailable.title}
          description={t.leakageIntelligence.dbUnavailable.body}
        />
      ) : li.errorCode ? (
        <ErrorState
          title={t.leakageIntelligence.errors.loadTitle}
          description={li.errorMessage ?? t.leakageIntelligence.errors.loadBody}
          onRetry={li.refresh}
        />
      ) : li.loading || !li.overview || !li.queue ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : tab === 'overview' ? (
        <LeakageOverviewPanel
          overview={li.overview}
          locale={locale}
          t={t}
          onOpenCase={openCase}
        />
      ) : (
        <LeakageQueuePanel
          filters={filters}
          zones={li.overview.zones}
          queue={li.queue}
          locale={locale}
          t={t}
          onChangeFilters={updateFilters}
          onResetFilters={() => setFilters(DEFAULT_LEAKAGE_FILTERS)}
          onOpenCase={openCase}
        />
      )}

      <LeakageCaseDrawer
        open={drawerOpen}
        dossier={dossier}
        loading={dossierLoading}
        canTriage={canTriage}
        canEscalate={canEscalate}
        actorRole={profile.role}
        locale={locale}
        t={t}
        onOpenChange={setDrawerOpen}
        onTriage={handleTriage}
        onSaveAssessments={handleSaveAssessments}
        onEscalate={handleEscalate}
        onReaffirm={handleReaffirm}
        onOverturn={handleOverturn}
      />
    </section>
  );
}

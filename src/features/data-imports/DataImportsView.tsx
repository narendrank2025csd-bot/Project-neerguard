import { useState } from 'react';
import { AlertTriangle, Database, Plus, RefreshCw } from 'lucide-react';
import type { AuthenticatedUserDto } from '../../../shared/auth.ts';
import type {
  DataImportBatchDetailDto,
  DataImportStatus,
} from '../../../shared/data-imports.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ErrorState } from '../../components/ui/ErrorState.tsx';
import { Skeleton } from '../../components/ui/Skeleton.tsx';
import type { Messages } from '../../i18n/index.ts';
import {
  dataSourceBadgeTone,
  formatInfraDateTime,
} from '../infrastructure-intelligence/constants.ts';
import { DataImportBatchDetail } from './DataImportBatchDetail.tsx';
import { DataImportWizardModal } from './DataImportWizardModal.tsx';
import { DataReadinessStrip } from './DataReadinessStrip.tsx';
import { GovernmentSourcesPanel } from './GovernmentSourcesPanel.tsx';
import { useDataImports } from './useDataImports.ts';

function statusBadgeTone(status: DataImportStatus): BadgeTone {
  switch (status) {
    case 'IMPORTED':
    case 'APPROVED':
      return 'success';
    case 'PENDING_APPROVAL':
    case 'VALIDATED':
      return 'info';
    case 'VALIDATING':
      return 'warning';
    case 'REJECTED':
    case 'FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export interface DataImportsViewProps {
  profile: AuthenticatedUserDto;
  locale: SupportedLocale;
  t: Messages;
}

export function DataImportsView({ profile, locale, t }: DataImportsViewProps) {
  const dt = t.dataImports;
  const di = useDataImports();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'batches' | 'sources'>('batches');
  const [selectedDetail, setSelectedDetail] = useState<DataImportBatchDetailDto | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const canUpload = hasPermission(profile.role, PERMISSIONS.WATER_BALANCE_WRITE);
  const canApprove = hasPermission(profile.role, PERMISSIONS.INSPECTIONS_CLOSE);

  const openBatch = async (importRef: string) => {
    setDetailError(null);
    try {
      const detail = await di.fetchBatchDetail(importRef);
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : dt.errorTitle);
    }
  };

  return (
    <section aria-label={dt.title} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-civic-navy">{dt.title}</h1>
            {di.readiness ? (
              <Badge
                tone={
                  di.readiness.persistenceMode === 'POSTGRES'
                    ? 'success'
                    : di.readiness.persistenceMode === 'IN_MEMORY_DEMO'
                      ? 'provenance'
                      : 'warning'
                }
              >
                {di.readiness.persistenceMode}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-muted">{dt.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpload ? (
            <Button
              size="sm"
              variant="primary"
              leadingIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setWizardOpen(true)}
            >
              {dt.actions.upload}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={di.refresh}
          >
            {dt.actions.refresh}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {(di.readiness?.persistenceMode === 'IN_MEMORY_DEMO' ||
          (di.readiness?.syntheticAssetCount ?? 0) > 0) ? (
          <div
            role="note"
            className="flex items-start gap-2 rounded-sm border border-provenance-border bg-provenance-bg px-4 py-2 text-xs text-provenance-ink"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{dt.demoWarning}</span>
          </div>
        ) : null}
        <div className="rounded-sm border border-status-info-border bg-status-info-bg px-4 py-2 text-xs text-status-info-fg">
          {dt.scadaNotice}
        </div>
      </div>

      {di.readiness ? <DataReadinessStrip t={t} readinessOverride={di.readiness} /> : null}

      <div className="flex flex-wrap gap-2 border-b border-border-default pb-2">
        <Button
          size="sm"
          variant={activeTab === 'batches' ? 'primary' : 'outline'}
          onClick={() => setActiveTab('batches')}
        >
          {dt.tabs.batches}
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'sources' ? 'primary' : 'outline'}
          onClick={() => setActiveTab('sources')}
        >
          {dt.tabs.sources}
        </Button>
      </div>

      {detailError ? (
        <div
          role="alert"
          className="rounded-sm border border-status-danger-border bg-status-danger-bg px-4 py-2 text-xs text-status-danger-fg"
        >
          {detailError}
        </div>
      ) : null}

      {activeTab === 'sources' ? (
        <GovernmentSourcesPanel
          locale={locale}
          t={t}
          canStage={canUpload}
          onStagedBatch={(batch) => {
            setSelectedDetail(batch);
            setActiveTab('batches');
            di.refresh();
          }}
        />
      ) : di.errorCode ? (
        <ErrorState
          title={dt.errorTitle}
          description={di.errorMessage ?? dt.errorTitle}
          retryLabel={t.states.retry}
          onRetry={di.refresh}
        />
      ) : di.loading && !di.readiness ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : di.batches.length === 0 ? (
        <EmptyState
          icon={<Database className="h-5 w-5" aria-hidden="true" />}
          title={dt.title}
          description={dt.emptyBatches}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="border-b border-border-default bg-surface-subtle text-ink-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Import Ref</th>
                <th className="px-4 py-2.5 font-medium">Dataset & File</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Rows (V/I/D)</th>
                <th className="px-4 py-2.5 font-medium">Imported</th>
                <th className="px-4 py-2.5 font-medium">Uploaded At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {di.batches.map((b) => (
                <tr
                  key={b.importRef}
                  onClick={() => void openBatch(b.importRef)}
                  className="cursor-pointer transition-colors hover:bg-surface-subtle"
                >
                  <td className="px-4 py-2.5 font-mono font-semibold text-civic-navy whitespace-nowrap">
                    {b.importRef}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink-primary">
                      {dt.categories[b.datasetCategory]}
                    </div>
                    <div className="text-[11px] text-ink-muted">{b.originalFilename}</div>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <Badge tone={dataSourceBadgeTone(b.sourceClassification)}>
                      {t.infrastructureIntelligence.dataSources[b.sourceClassification]}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <Badge tone={statusBadgeTone(b.status)}>{dt.statuses[b.status]}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                    {b.validRows} / {b.invalidRows} / {b.duplicateRows}
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-civic-navy whitespace-nowrap">
                    {b.importedRows}
                  </td>
                  <td className="px-4 py-2.5 text-ink-muted tabular-nums whitespace-nowrap">
                    {formatInfraDateTime(b.createdAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <DataImportWizardModal
        open={wizardOpen}
        locale={locale}
        t={t}
        onOpenChange={setWizardOpen}
        onDownloadTemplate={di.downloadTemplate}
        onUpload={async (input) => {
          const created = await di.uploadBatch(input);
          setSelectedDetail(created);
        }}
      />

      <DataImportBatchDetail
        batch={selectedDetail}
        open={selectedDetail !== null}
        actorUserId={profile.id}
        canUpload={canUpload}
        canApprove={canApprove}
        locale={locale}
        t={t}
        onOpenChange={(open) => {
          if (!open) setSelectedDetail(null);
        }}
        onUpdated={setSelectedDetail}
        onToggleRow={di.toggleRow}
        onSubmit={di.submitBatch}
        onApprove={di.approveBatch}
        onReject={di.rejectBatch}
        onExecute={di.executeBatch}
        onDownloadReport={di.downloadValidationReport}
      />
    </section>
  );
}

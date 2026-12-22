import { useState } from 'react';
import { Download } from 'lucide-react';
import type {
  DataImportBatchDetailDto,
  DataImportStatus,
} from '../../../shared/data-imports.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent } from '../../components/ui/Dialog.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';
import {
  dataSourceBadgeTone,
  formatInfraDateTime,
} from '../infrastructure-intelligence/constants.ts';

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

export interface DataImportBatchDetailProps {
  batch: DataImportBatchDetailDto | null;
  open: boolean;
  actorUserId: string;
  canUpload: boolean;
  canApprove: boolean;
  locale: SupportedLocale;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onUpdated: (updated: DataImportBatchDetailDto) => void;
  onToggleRow: (
    importRef: string,
    rowId: string,
    approvedForImport: boolean,
  ) => Promise<DataImportBatchDetailDto>;
  onSubmit: (
    importRef: string,
    expectedVersion: number,
    notes?: string,
  ) => Promise<DataImportBatchDetailDto>;
  onApprove: (
    importRef: string,
    expectedVersion: number,
    notes?: string,
  ) => Promise<DataImportBatchDetailDto>;
  onReject: (
    importRef: string,
    expectedVersion: number,
    reason: string,
  ) => Promise<DataImportBatchDetailDto>;
  onExecute: (importRef: string, expectedVersion: number) => Promise<DataImportBatchDetailDto>;
  onDownloadReport: (importRef: string) => Promise<void>;
}

export function DataImportBatchDetail({
  batch,
  open,
  actorUserId,
  canUpload,
  canApprove,
  locale,
  t,
  onOpenChange,
  onUpdated,
  onToggleRow,
  onSubmit,
  onApprove,
  onReject,
  onExecute,
  onDownloadReport,
}: DataImportBatchDetailProps) {
  const dt = t.dataImports;
  const [tab, setTab] = useState<'preview' | 'audit'>('preview');
  const [rowFilter, setRowFilter] = useState<'ALL' | 'VALID' | 'INVALID' | 'DUPLICATE'>('ALL');
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  if (!batch) return null;

  const isSelfUpload = batch.uploadedByUserId === actorUserId;
  const canEditRows =
    canUpload && (batch.status === 'VALIDATED' || batch.status === 'PENDING_APPROVAL');

  const filteredRows = batch.rows.filter((r) => {
    if (rowFilter === 'ALL') return true;
    if (rowFilter === 'DUPLICATE') return r.validationStatus === 'DUPLICATE' || r.isDuplicate;
    return r.validationStatus === rowFilter;
  });

  const runAction = async (fn: () => Promise<DataImportBatchDetailDto>, okMsg: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await fn();
      onUpdated(updated);
      setFeedback({ kind: 'ok', text: okMsg });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`${batch.importRef} — ${dt.categories[batch.datasetCategory]}`}
        description={`${batch.originalFilename} · v${batch.rowVersion} · ${formatInfraDateTime(batch.createdAt, locale)}`}
        closeLabel={dt.actions.close}
        size="lg"
        className="max-w-4xl"
      >
        <div className="space-y-4 text-xs">
          {/* Status + Provenance + Report */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={statusBadgeTone(batch.status)}>{dt.statuses[batch.status]}</Badge>
              <Badge tone={dataSourceBadgeTone(batch.sourceClassification)}>
                {t.infrastructureIntelligence.dataSources[batch.sourceClassification]}
              </Badge>
              {batch.districtCode ? <Badge tone="neutral">{batch.districtCode}</Badge> : null}
            </div>
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void onDownloadReport(batch.importRef)}
            >
              {dt.actions.downloadReport}
            </Button>
          </div>

          {/* Summary counters */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {[
              { label: dt.metrics.totalRows, value: batch.totalRows, cls: 'text-civic-navy' },
              { label: dt.metrics.validRows, value: batch.validRows, cls: 'text-status-success-fg' },
              { label: dt.metrics.invalidRows, value: batch.invalidRows, cls: 'text-status-danger-fg' },
              { label: dt.metrics.duplicateRows, value: batch.duplicateRows, cls: 'text-status-warning-fg' },
              { label: dt.metrics.approvedRows, value: batch.approvedRows, cls: 'text-water-teal' },
              { label: dt.metrics.importedRows, value: batch.importedRows, cls: 'text-civic-navy' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-sm border border-border-subtle bg-surface-subtle p-2 text-center"
              >
                <div className="text-[10px] text-ink-muted">{item.label}</div>
                <div className={`mt-0.5 text-base font-semibold tabular-nums ${item.cls}`}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {feedback ? (
            <div
              role="alert"
              className={`rounded-sm border px-3 py-2 ${
                feedback.kind === 'ok'
                  ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
                  : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          {batch.resultSummary ? (
            <div className="rounded-sm border border-status-info-border bg-status-info-bg p-3 text-status-info-fg space-y-1">
              <div className="font-semibold">
                Import Summary: {batch.resultSummary.importedCount} imported ·{' '}
                {batch.resultSummary.skippedCount} skipped · {batch.resultSummary.failedCount} failed
                {batch.resultSummary.unmappedCount > 0
                  ? ` · ${batch.resultSummary.unmappedCount} unmapped`
                  : ''}
              </div>
              {batch.resultSummary.errors.length > 0 ? (
                <ul className="list-disc pl-4 text-[11px]">
                  {batch.resultSummary.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {batch.rejectionReason ? (
            <div className="rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2 text-status-danger-fg">
              <strong>Rejection Reason:</strong> {batch.rejectionReason}
            </div>
          ) : null}

          {/* Workflow Actions */}
          <div className="space-y-2 rounded-sm border border-border-subtle bg-surface-subtle p-3">
            {batch.status === 'PENDING_APPROVAL' && canApprove && isSelfUpload ? (
              <p className="text-status-warning-fg">{dt.detail.selfApprovalNote}</p>
            ) : null}

            <div className="flex flex-wrap items-end gap-2">
              {canUpload && batch.status === 'VALIDATED' && batch.approvedRows > 0 ? (
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => onSubmit(batch.importRef, batch.rowVersion),
                      'Batch submitted for approval.',
                    )
                  }
                >
                  {dt.actions.submitApproval}
                </Button>
              ) : null}

              {canApprove && batch.status === 'PENDING_APPROVAL' && !isSelfUpload ? (
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => onApprove(batch.importRef, batch.rowVersion),
                      'Batch approved for import.',
                    )
                  }
                >
                  {dt.actions.approve}
                </Button>
              ) : null}

              {canUpload && batch.status === 'APPROVED' ? (
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => onExecute(batch.importRef, batch.rowVersion),
                      'Approved records imported into the registry.',
                    )
                  }
                >
                  {dt.actions.executeImport}
                </Button>
              ) : null}

              {canApprove &&
              (batch.status === 'VALIDATED' || batch.status === 'PENDING_APPROVAL') ? (
                <div className="flex flex-1 flex-wrap items-end gap-2 min-w-[260px]">
                  <div className="flex-1 min-w-[180px]">
                    <Input
                      label={dt.detail.rejectReasonLabel}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={dt.detail.rejectReasonPlaceholder}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || rejectReason.trim().length < 5}
                    onClick={() =>
                      void runAction(
                        () => onReject(batch.importRef, batch.rowVersion, rejectReason.trim()),
                        'Batch rejected.',
                      )
                    }
                  >
                    {dt.actions.reject}
                  </Button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-border-subtle">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`border-b-2 px-3 py-2 font-medium cursor-pointer ${
                tab === 'preview'
                  ? 'border-civic-navy text-civic-navy'
                  : 'border-transparent text-ink-muted hover:text-ink-primary'
              }`}
            >
              {dt.detail.tabs.preview} ({batch.rows.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`border-b-2 px-3 py-2 font-medium cursor-pointer ${
                tab === 'audit'
                  ? 'border-civic-navy text-civic-navy'
                  : 'border-transparent text-ink-muted hover:text-ink-primary'
              }`}
            >
              {dt.detail.tabs.audit} ({batch.auditTrail.length})
            </button>
          </div>

          {tab === 'preview' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'ALL', label: dt.detail.filterAll },
                    { id: 'VALID', label: dt.detail.filterValid },
                    { id: 'INVALID', label: dt.detail.filterInvalid },
                    { id: 'DUPLICATE', label: dt.detail.filterDuplicate },
                  ] as const
                ).map((f) => (
                  <Button
                    key={f.id}
                    size="sm"
                    variant={rowFilter === f.id ? 'primary' : 'outline'}
                    onClick={() => setRowFilter(f.id)}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>

              {filteredRows.length === 0 ? (
                <p className="py-6 text-center text-ink-muted">{dt.detail.emptyRows}</p>
              ) : (
                <div className="max-h-80 overflow-auto rounded-sm border border-border-subtle">
                  <table className="w-full min-w-[680px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 border-b border-border-default bg-surface-subtle text-ink-muted">
                      <tr>
                        <th className="px-2.5 py-2">Sel</th>
                        <th className="px-2.5 py-2">Row</th>
                        <th className="px-2.5 py-2">Asset Ref</th>
                        <th className="px-2.5 py-2">Status</th>
                        <th className="px-2.5 py-2">Validation Messages</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {filteredRows.map((row) => (
                        <tr key={row.id} className="align-top">
                          <td className="px-2.5 py-2">
                            <input
                              type="checkbox"
                              checked={row.approvedForImport}
                              disabled={!canEditRows || row.validationStatus !== 'VALID' || busy}
                              onChange={(e) =>
                                void runAction(
                                  () =>
                                    onToggleRow(batch.importRef, row.id, e.target.checked),
                                  'Row selection updated.',
                                )
                              }
                              aria-label={`Select row ${row.rowNumber}`}
                            />
                          </td>
                          <td className="px-2.5 py-2 font-mono tabular-nums text-ink-muted">
                            {row.rowNumber}
                          </td>
                          <td className="px-2.5 py-2 font-mono font-semibold text-civic-navy">
                            {row.targetAssetRef ?? '—'}
                          </td>
                          <td className="px-2.5 py-2">
                            <Badge
                              tone={
                                row.validationStatus === 'VALID' || row.validationStatus === 'IMPORTED'
                                  ? 'success'
                                  : row.validationStatus === 'DUPLICATE'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {dt.rowStatuses[row.validationStatus]}
                            </Badge>
                          </td>
                          <td className="px-2.5 py-2 space-y-0.5">
                            {row.errors.map((err, i) => (
                              <div key={i} className="text-status-danger-fg">
                                [{err.field}] {err.message}
                              </div>
                            ))}
                            {row.warnings.map((w, i) => (
                              <div key={i} className="text-status-warning-fg">
                                [{w.field}] {w.message}
                              </div>
                            ))}
                            {row.errors.length === 0 && row.warnings.length === 0 ? (
                              <span className="text-ink-muted">OK</span>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div>
              {batch.auditTrail.length === 0 ? (
                <p className="py-6 text-center text-ink-muted">{dt.detail.emptyAudit}</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {batch.auditTrail.map((evt) => (
                    <li key={evt.id} className="py-2.5 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-civic-navy">
                          {evt.action}
                        </span>
                        <span className="text-[11px] text-ink-muted tabular-nums">
                          {evt.actorRole} · {formatInfraDateTime(evt.occurredAt, locale)}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-secondary">
                        {evt.previousStatus ?? '—'} → {evt.newStatus ?? '—'}
                        {evt.reason ? ` · ${evt.reason}` : ''}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

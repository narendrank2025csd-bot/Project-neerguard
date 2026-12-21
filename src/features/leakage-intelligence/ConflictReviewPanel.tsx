import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { PostConfirmationConflictStateDto } from '../../../shared/leakage-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface ConflictReviewPanelProps {
  conflicts: PostConfirmationConflictStateDto;
  canEdit: boolean;
  t: Messages;
  onReaffirm: (confirmationAuditId: string, conflictKeysResolved: string[], rationale: string) => Promise<void>;
  onOverturn: (confirmationAuditId: string, conflictKeysResolved: string[], rationale: string) => Promise<void>;
}

export function ConflictReviewPanel({
  conflicts,
  canEdit,
  t,
  onReaffirm,
  onOverturn,
}: ConflictReviewPanelProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [rationale, setRationale] = useState('');
  const [submitting, setSubmitting] = useState<'reaffirm' | 'overturn' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleAction = async (mode: 'reaffirm' | 'overturn') => {
    setError(null);
    if (!conflicts.activeConfirmationAuditId) return;
    if (selectedKeys.length === 0) {
      setError(t.leakageIntelligence.messages.selectConflictError);
      return;
    }
    if (rationale.trim().length < 10) {
      setError(t.leakageIntelligence.messages.rationaleMinError);
      return;
    }
    setSubmitting(mode);
    try {
      if (mode === 'reaffirm') {
        await onReaffirm(conflicts.activeConfirmationAuditId, selectedKeys, rationale.trim());
      } else {
        await onOverturn(conflicts.activeConfirmationAuditId, selectedKeys, rationale.trim());
      }
      setSelectedKeys([]);
      setRationale('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.resolveConflictFailed,
      );
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="space-y-3 rounded-sm border border-border-default bg-surface-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-civic-navy">
          {t.leakageIntelligence.dossier.conflictsTitle}
        </h4>
        {conflicts.hasUnresolvedConflict ? (
          <Badge tone="danger" icon={<AlertTriangle className="h-3 w-3" />}>
            {conflicts.unresolvedConflictKeys.length} {t.leakageIntelligence.common.unresolvedCount}
          </Badge>
        ) : (
          <Badge tone="success" icon={<CheckCircle2 className="h-3 w-3" />}>
            {t.leakageIntelligence.common.clear}
          </Badge>
        )}
      </div>

      {conflicts.hasUnresolvedConflict ? (
        <div className="rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-fg">
          {t.leakageIntelligence.banners.conflictActive}
        </div>
      ) : null}

      {conflicts.conflicts.length === 0 ? (
        <p className="text-xs text-ink-muted">{t.leakageIntelligence.dossier.noConflicts}</p>
      ) : (
        <div className="space-y-2">
          {conflicts.conflicts.map((item) => (
            <div
              key={item.conflictKey}
              className="rounded-sm border border-border-subtle p-3 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <label className="flex items-start gap-2 cursor-pointer">
                  {canEdit && !item.resolved ? (
                    <input
                      type="checkbox"
                      checked={selectedKeys.includes(item.conflictKey)}
                      onChange={() => toggleKey(item.conflictKey)}
                      className="mt-0.5"
                    />
                  ) : null}
                  <div>
                    <span className="font-semibold text-ink-primary">
                      {t.leakageIntelligence.causeCategories[item.observedCause]}
                    </span>
                    <span className="ml-2 text-[11px] text-ink-muted">
                      {item.serverReceivedAt.slice(0, 19).replace('T', ' ')}Z
                    </span>
                    <p className="mt-1 text-ink-secondary">{item.notes}</p>
                  </div>
                </label>
                <Badge tone={item.resolved ? 'success' : 'danger'}>
                  {item.resolved
                    ? item.resolutionAction
                      ? t.leakageIntelligence.resolutionActions[item.resolutionAction]
                      : t.leakageIntelligence.common.resolved
                    : t.leakageIntelligence.common.unresolved}
                </Badge>
              </div>
              {item.clockSkewWarning ? (
                <p className="mt-2 flex items-center gap-1 text-[11px] text-status-warning-fg">
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{t.leakageIntelligence.dossier.clockSkewNotice}</span>
                </p>
              ) : null}
              {item.resolutionRationale ? (
                <p className="mt-1 text-[11px] text-ink-muted">
                  {t.leakageIntelligence.common.resolution}: {item.resolutionRationale}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {canEdit && conflicts.hasUnresolvedConflict && conflicts.activeConfirmationAuditId ? (
        <div className="space-y-2 border-t border-border-subtle pt-3">
          <label htmlFor="conflict-rationale" className="block text-xs font-medium text-ink-muted">
            {t.leakageIntelligence.dossier.rationaleLabel}
          </label>
          <textarea
            id="conflict-rationale"
            rows={2}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            className="w-full rounded-sm border border-border-default bg-surface-card px-3 py-2 text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-water-teal"
          />
          {error ? (
            <p role="alert" className="text-xs text-status-danger-fg">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={submitting === 'reaffirm'}
              onClick={() => handleAction('reaffirm')}
            >
              {t.leakageIntelligence.actions.reaffirm}
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={submitting === 'overturn'}
              onClick={() => handleAction('overturn')}
            >
              {t.leakageIntelligence.actions.overturn}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

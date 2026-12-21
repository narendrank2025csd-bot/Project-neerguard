import { useState } from 'react';
import type { AnomalyStatus } from '../../../shared/enums.ts';
import type { LeakageCaseDossierDto } from '../../../shared/leakage-intelligence.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent, DialogFooter } from '../../components/ui/Dialog.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface TriageActionDialogProps {
  open: boolean;
  dossier: LeakageCaseDossierDto;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: {
    targetStatus: AnomalyStatus;
    note?: string;
    confirmedObservationId?: string;
  }) => Promise<void>;
}

export function TriageActionDialog({
  open,
  dossier,
  t,
  onOpenChange,
  onSubmit,
}: TriageActionDialogProps) {
  const allowed = dossier.allowedTransitions.filter((s) => s !== 'ESCALATED_TO_INSPECTION');
  const [targetStatus, setTargetStatus] = useState<AnomalyStatus>(allowed[0] ?? dossier.caseItem.status);
  const [note, setNote] = useState('');
  const [confirmedObsId, setConfirmedObsId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leakObservations = dossier.linkedInspections.flatMap((insp) =>
    insp.observations
      .filter((o) => o.observedCause === 'PHYSICAL_LEAKAGE')
      .map((o) => ({
        id: o.id,
        label: `${insp.workOrderCode} · ${new Date(o.serverReceivedAt).toISOString().slice(0, 16)}Z · ${o.notes}`,
      })),
  );

  const handleConfirm = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        targetStatus,
        note: note.trim() || undefined,
        confirmedObservationId: targetStatus === 'CONFIRMED_LEAK' ? confirmedObsId || undefined : undefined,
      });
      setNote('');
      setConfirmedObsId('');
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.updateStatusFailed,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t.leakageIntelligence.dossier.triageDialogTitle}
        closeLabel={t.leakageIntelligence.actions.close}
        size="md"
      >
        <div className="space-y-4">
          <div>
            <Select
              id="triage-status"
              label={t.leakageIntelligence.table.status}
              value={targetStatus}
              onValueChange={(v) => setTargetStatus(v as AnomalyStatus)}
              options={allowed.map((st) => ({
                value: st,
                label: t.leakageIntelligence.anomalyStatuses[st],
              }))}
            />
          </div>

          {targetStatus === 'CONFIRMED_LEAK' ? (
            <div>
              <Select
                id="triage-obs"
                label={t.leakageIntelligence.dossier.confirmedObsLabel}
                placeholder={t.leakageIntelligence.common.selectObservation}
                value={confirmedObsId || undefined}
                onValueChange={(v) => setConfirmedObsId(v)}
                options={leakObservations.map((o) => ({ value: o.id, label: o.label }))}
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="triage-note" className="mb-1 block text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.dossier.triageNoteLabel}
            </label>
            <textarea
              id="triage-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-sm border border-border-default bg-surface-card px-3 py-2 text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-water-teal"
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs text-status-danger-fg">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t.leakageIntelligence.actions.cancel}
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={allowed.length === 0 || (targetStatus === 'CONFIRMED_LEAK' && !confirmedObsId)}
            onClick={handleConfirm}
          >
            {t.leakageIntelligence.actions.triage}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

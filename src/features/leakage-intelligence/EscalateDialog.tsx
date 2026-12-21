import { useState } from 'react';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent, DialogFooter } from '../../components/ui/Dialog.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface EscalateDialogProps {
  open: boolean;
  defaultTitle: string;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: { title: string; description?: string; note?: string }) => Promise<void>;
}

export function EscalateDialog({
  open,
  defaultTitle,
  t,
  onOpenChange,
  onSubmit,
}: EscalateDialogProps) {
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEscalate = async () => {
    setError(null);
    if (title.trim().length < 3) {
      setError(t.leakageIntelligence.messages.workOrderTitleMinError);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setDescription('');
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.leakageIntelligence.messages.escalateFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t.leakageIntelligence.dossier.escalateDialogTitle}
        description={t.leakageIntelligence.dossier.escalateDialogDesc}
        closeLabel={t.leakageIntelligence.actions.close}
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="esc-title" className="mb-1 block text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.dossier.workOrderTitle}
            </label>
            <Input id="esc-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="esc-desc" className="mb-1 block text-xs font-medium text-ink-muted">
              {t.leakageIntelligence.dossier.workOrderDesc}
            </label>
            <textarea
              id="esc-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
          <Button variant="primary" loading={submitting} onClick={handleEscalate}>
            {t.leakageIntelligence.actions.escalate}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

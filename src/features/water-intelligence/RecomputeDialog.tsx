import { useState, type FormEvent } from 'react';
import type {
  RecomputeWaterBalanceInput,
  RecomputeWaterBalanceResponseDto,
  ZoneFilterOptionDto,
} from '../../../shared/water-intelligence.ts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Input,
} from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';
import { ApiClientError } from '../../lib/api-client.ts';

export function RecomputeDialog({
  open,
  onOpenChange,
  zones,
  onRecompute,
  onCompleted,
  t,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  zones: readonly ZoneFilterOptionDto[];
  onRecompute: (input: RecomputeWaterBalanceInput) => Promise<RecomputeWaterBalanceResponseDto>;
  onCompleted: () => void;
  t: Messages;
}) {
  const [periodStart, setPeriodStart] = useState('2026-11-01');
  const [periodEnd, setPeriodEnd] = useState('2026-11-30');
  const [underRegPct, setUnderRegPct] = useState('0');
  const [unauthorisedKl, setUnauthorisedKl] = useState('0');
  const [dataErrorKl, setDataErrorKl] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecomputeWaterBalanceResponseDto | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (zones.length === 0) {
      setError(t.waterIntelligence.common.noData);
      return;
    }
    setSubmitting(true);
    try {
      const response = await onRecompute({
        zoneIds: zones.map((z) => z.id),
        periodStart,
        periodEnd,
        meterUnderRegistrationPct: Number(underRegPct) || 0,
        estimatedUnauthorisedKl: Number(unauthorisedKl) || 0,
        dataHandlingErrorKl: Number(dataErrorKl) || 0,
      });
      setResult(response);
      onCompleted();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Recomputation failed.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t.waterIntelligence.recompute.title}
        description={t.waterIntelligence.recompute.description}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={t.waterIntelligence.recompute.periodStart}
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              required
            />
            <Input
              label={t.waterIntelligence.recompute.periodEnd}
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label={t.waterIntelligence.recompute.underRegPct}
              type="number"
              min="0"
              max="40"
              step="0.1"
              value={underRegPct}
              onChange={(e) => setUnderRegPct(e.target.value)}
            />
            <Input
              label={t.waterIntelligence.recompute.unauthorisedKl}
              type="number"
              min="0"
              step="1"
              value={unauthorisedKl}
              onChange={(e) => setUnauthorisedKl(e.target.value)}
            />
            <Input
              label={t.waterIntelligence.recompute.dataErrorKl}
              type="number"
              min="0"
              step="1"
              value={dataErrorKl}
              onChange={(e) => setDataErrorKl(e.target.value)}
            />
          </div>

          {error ? (
            <div role="alert" className="rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-fg">
              {error}
            </div>
          ) : null}

          {result ? (
            <div className="space-y-2 rounded-md border border-border-default bg-surface-subtle p-3 text-xs">
              <div className="font-semibold text-ink-primary">{t.waterIntelligence.recompute.resultsTitle}</div>
              {result.outcomes.map((o) => (
                <div key={o.zoneId} className="flex items-center justify-between gap-2">
                  <span className="font-medium">{o.zoneCode}</span>
                  <Badge tone={o.status === 'RECOMPUTED' ? 'success' : o.status === 'CONFLICT' ? 'danger' : 'warning'}>
                    {o.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {result ? t.waterIntelligence.recompute.close : t.waterIntelligence.recompute.cancel}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? t.waterIntelligence.recompute.running : t.waterIntelligence.recompute.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

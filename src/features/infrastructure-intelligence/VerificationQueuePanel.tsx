import { useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type {
  VerificationQueueItemDto,
  VerifyRecordInput,
} from '../../../shared/water-resources.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';
import {
  dataSourceBadgeTone,
  formatInfraDateTime,
  verificationBadgeTone,
} from './constants.ts';

export interface VerificationQueuePanelProps {
  items: readonly VerificationQueueItemDto[];
  currentUserId: string;
  canVerify: boolean;
  locale: SupportedLocale;
  t: Messages;
  onVerifyAsset: (assetRef: string, input: VerifyRecordInput) => Promise<void>;
  onVerifyObservation: (observationId: string, input: VerifyRecordInput) => Promise<void>;
}

export function VerificationQueuePanel({
  items,
  currentUserId,
  canVerify,
  locale,
  t,
  onVerifyAsset,
  onVerifyObservation,
}: VerificationQueuePanelProps) {
  const it = t.infrastructureIntelligence;
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleDecision = async (item: VerificationQueueItemDto, decision: 'VERIFIED' | 'REJECTED') => {
    const key = `${item.entityType}:${item.id}`;
    const note = (notes[key] ?? '').trim();
    if (decision === 'REJECTED' && note.length < 5) {
      setFeedback({
        kind: 'err',
        text: 'Enter a rejection reason (at least 5 characters) before rejecting.',
      });
      return;
    }

    setBusyId(key);
    setFeedback(null);
    try {
      const payload: VerifyRecordInput = { decision, note: note || undefined };
      if (item.entityType === 'RESOURCE') {
        await onVerifyAsset(item.assetRef, payload);
      } else {
        await onVerifyObservation(item.id, payload);
      }
      setNotes((prev) => ({ ...prev, [key]: '' }));
      setFeedback({
        kind: 'ok',
        text: `${item.entityType === 'RESOURCE' ? 'Resource' : 'Observation'} ${decision.toLowerCase()}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to record verification decision.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-civic-navy">
          {it.waterWorkflow.verificationTitle} ({items.length})
        </h2>
        <span className="text-[11px] text-ink-muted">{it.waterWorkflow.selfVerifyNotice}</span>
      </div>

      {feedback ? (
        <div
          role="alert"
          className={`rounded-sm border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
              : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
          title={it.waterWorkflow.verificationTitle}
          description={it.waterWorkflow.verificationEmpty}
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const key = `${item.entityType}:${item.id}`;
            const isSelf = Boolean(item.submittedByUserId && item.submittedByUserId === currentUserId);
            return (
              <Card key={key} padded className="space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={item.entityType === 'RESOURCE' ? 'info' : 'neutral'}>
                        {item.entityType}
                      </Badge>
                      <span className="font-mono font-semibold text-civic-navy">
                        {item.assetRef}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {locale === 'ta' ? item.assetNameTa : item.assetNameEn}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {item.districtNameEn} · {formatInfraDateTime(item.submittedAt, locale)}
                      {item.sourceProvider ? ` · ${item.sourceProvider}` : ''}
                      {item.sourceReference ? ` (${item.sourceReference})` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={dataSourceBadgeTone(item.dataOrigin)}>
                      {it.dataSources[item.dataOrigin]}
                    </Badge>
                    <Badge tone={verificationBadgeTone(item.verificationStatus)}>
                      {it.verificationStatuses[item.verificationStatus]}
                    </Badge>
                    {item.isDuplicateWarning ? (
                      <Badge tone="warning">
                        <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        {it.waterWorkflow.duplicateWarning}
                      </Badge>
                    ) : null}
                  </div>
                </div>

                {item.measurementSummary ? (
                  <div className="rounded-sm border border-border-subtle bg-surface-subtle px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-civic-navy tabular-nums">
                        {item.measurementSummary.measurementType}: {item.measurementSummary.value}{' '}
                        {item.measurementSummary.unit}
                      </span>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {item.measurementSummary.collectionMethod} ·{' '}
                        {formatInfraDateTime(item.measurementSummary.observedAt, locale)}
                      </span>
                    </div>
                    {item.measurementSummary.correctionReason ? (
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        Correction: {item.measurementSummary.correctionReason}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {canVerify ? (
                  isSelf ? (
                    <div className="rounded-sm border border-border-default bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-secondary">
                      {it.waterWorkflow.selfVerifyNotice}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex-1">
                        <Input
                          value={notes[key] ?? ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [key]: e.target.value }))}
                          placeholder={it.waterWorkflow.reasonPlaceholder}
                          aria-label={it.waterWorkflow.reasonPlaceholder}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busyId === key}
                          leadingIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => void handleDecision(item, 'VERIFIED')}
                        >
                          {it.actions.verifyApprove}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === key}
                          leadingIcon={<XCircle className="h-3.5 w-3.5" />}
                          onClick={() => void handleDecision(item, 'REJECTED')}
                        >
                          {it.actions.verifyReject}
                        </Button>
                      </div>
                    </div>
                  )
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

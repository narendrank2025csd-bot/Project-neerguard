import { useState } from 'react';
import { Globe, EyeOff } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import type {
  PublicationOverviewDto,
  PublishRecordInput,
  UnpublishRecordInput,
  VerificationQueueItemDto,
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
  publicationBadgeTone,
  verificationBadgeTone,
} from './constants.ts';

export interface PublicationPanelProps {
  overview: PublicationOverviewDto | null;
  currentUserId: string;
  canPublish: boolean;
  locale: SupportedLocale;
  t: Messages;
  onPublishAsset: (assetRef: string, input: PublishRecordInput) => Promise<void>;
  onUnpublishAsset: (assetRef: string, input: UnpublishRecordInput) => Promise<void>;
  onPublishObservation: (observationId: string, input: PublishRecordInput) => Promise<void>;
  onUnpublishObservation: (observationId: string, input: UnpublishRecordInput) => Promise<void>;
}

export function PublicationPanel({
  overview,
  currentUserId,
  canPublish,
  locale,
  t,
  onPublishAsset,
  onUnpublishAsset,
  onPublishObservation,
  onUnpublishObservation,
}: PublicationPanelProps) {
  const it = t.infrastructureIntelligence;
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  if (!overview) return null;

  const handlePublish = async (item: VerificationQueueItemDto) => {
    const key = `${item.entityType}:${item.id}`;
    setBusyId(key);
    setFeedback(null);
    try {
      const note = (notes[key] ?? '').trim() || undefined;
      if (item.entityType === 'RESOURCE') {
        await onPublishAsset(item.assetRef, { note });
      } else {
        await onPublishObservation(item.id, { note });
      }
      setNotes((prev) => ({ ...prev, [key]: '' }));
      setFeedback({ kind: 'ok', text: 'Record published for citizen portal visibility.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to publish record.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUnpublish = async (item: VerificationQueueItemDto) => {
    const key = `${item.entityType}:${item.id}`;
    const note = (notes[key] ?? '').trim();
    if (note.length < 5) {
      setFeedback({
        kind: 'err',
        text: 'Enter a reason (at least 5 characters) before unpublishing.',
      });
      return;
    }
    setBusyId(key);
    setFeedback(null);
    try {
      if (item.entityType === 'RESOURCE') {
        await onUnpublishAsset(item.assetRef, { note });
      } else {
        await onUnpublishObservation(item.id, { note });
      }
      setNotes((prev) => ({ ...prev, [key]: '' }));
      setFeedback({ kind: 'ok', text: 'Record unpublished and removed from public endpoints.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to unpublish record.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-civic-navy">{it.waterWorkflow.publicationTitle}</h2>
        <p className="text-xs text-ink-muted">{it.waterWorkflow.publicEligibleNote}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Resources Ready</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
            {overview.readyToPublishResources}
          </div>
        </Card>
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Resources Published</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-status-success-fg">
            {overview.publishedResources}
          </div>
        </Card>
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Resources Unpublished</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-status-warning-fg">
            {overview.unpublishedResources}
          </div>
        </Card>
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Obs. Ready</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-civic-navy">
            {overview.readyToPublishObservations}
          </div>
        </Card>
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Obs. Published</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-status-success-fg">
            {overview.publishedObservations}
          </div>
        </Card>
        <Card padded className="p-3">
          <div className="text-[10px] text-ink-muted">Obs. Unpublished</div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-status-warning-fg">
            {overview.unpublishedObservations}
          </div>
        </Card>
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

      {overview.items.length === 0 ? (
        <EmptyState
          icon={<Globe className="h-5 w-5" aria-hidden="true" />}
          title={it.waterWorkflow.publicationTitle}
          description={it.waterWorkflow.publicationEmpty}
        />
      ) : (
        <div className="space-y-3">
          {overview.items.map((item) => {
            const key = `${item.entityType}:${item.id}`;
            const isSelf = Boolean(item.submittedByUserId && item.submittedByUserId === currentUserId);
            return (
              <Card key={key} padded className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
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
                    {item.measurementSummary ? (
                      <div className="text-[11px] text-ink-secondary tabular-nums">
                        {item.measurementSummary.measurementType}: {item.measurementSummary.value}{' '}
                        {item.measurementSummary.unit} ·{' '}
                        {formatInfraDateTime(item.measurementSummary.observedAt, locale)}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={dataSourceBadgeTone(item.dataOrigin)}>
                      {it.dataSources[item.dataOrigin]}
                    </Badge>
                    <Badge tone={verificationBadgeTone(item.verificationStatus)}>
                      {it.verificationStatuses[item.verificationStatus]}
                    </Badge>
                    <Badge tone={publicationBadgeTone(item.publicationStatus)}>
                      {it.publicationStatuses[item.publicationStatus]}
                    </Badge>
                  </div>
                </div>

                {canPublish ? (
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
                      {item.publicationStatus !== 'PUBLISHED' && !isSelf ? (
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busyId === key}
                          leadingIcon={<Globe className="h-3.5 w-3.5" />}
                          onClick={() => void handlePublish(item)}
                        >
                          {it.actions.publish}
                        </Button>
                      ) : null}
                      {item.publicationStatus === 'PUBLISHED' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === key}
                          leadingIcon={<EyeOff className="h-3.5 w-3.5" />}
                          onClick={() => void handleUnpublish(item)}
                        >
                          {it.actions.unpublish}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <Card padded className="space-y-3 text-xs">
        <h3 className="font-semibold text-civic-navy">{it.waterWorkflow.historyTitle}</h3>
        {overview.history.length === 0 ? (
          <p className="text-ink-muted">No workflow or publication events recorded yet.</p>
        ) : (
          <ol className="divide-y divide-border-subtle border-y border-border-subtle">
            {overview.history.slice(0, 30).map((evt) => (
              <li key={evt.id} className="space-y-0.5 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-civic-navy">
                    {evt.action} · <span className="font-mono">{evt.assetRef}</span> ({evt.entityType})
                  </span>
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {evt.actorRole} · {formatInfraDateTime(evt.createdAt, locale)}
                  </span>
                </div>
                {evt.note ? <p className="text-ink-secondary">{evt.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

import { useState } from 'react';
import { Clock, ShieldAlert } from 'lucide-react';
import type { AnomalyStatus, LossCauseCategory, SupportedLocale, UserRole } from '../../../shared/enums.ts';
import type { LeakageCaseDossierDto } from '../../../shared/leakage-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent } from '../../components/ui/Dialog.tsx';
import type { Messages } from '../../i18n/index.ts';
import { AssessmentEditor } from './AssessmentEditor.tsx';
import { ConflictReviewPanel } from './ConflictReviewPanel.tsx';
import { EscalateDialog } from './EscalateDialog.tsx';
import { IncidentAssetLinkPanel } from '../infrastructure-intelligence/IncidentAssetLinkPanel.tsx';
import { TriageActionDialog } from './TriageActionDialog.tsx';

export interface LeakageCaseDrawerProps {
  open: boolean;
  dossier: LeakageCaseDossierDto | null;
  loading: boolean;
  canTriage: boolean;
  canEscalate: boolean;
  actorRole?: UserRole | null;
  locale: SupportedLocale;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onTriage: (payload: {
    targetStatus: AnomalyStatus;
    note?: string;
    confirmedObservationId?: string;
  }) => Promise<void>;
  onSaveAssessments: (
    items: { causeCategory: LossCauseCategory; estimatedCauseWeightPct: number; evidenceSummary: string }[],
  ) => Promise<void>;
  onEscalate: (payload: { title: string; description?: string }) => Promise<void>;
  onReaffirm: (confirmationAuditId: string, conflictKeysResolved: string[], rationale: string) => Promise<void>;
  onOverturn: (confirmationAuditId: string, conflictKeysResolved: string[], rationale: string) => Promise<void>;
}

export function LeakageCaseDrawer({
  open,
  dossier,
  loading,
  canTriage,
  canEscalate,
  actorRole = null,
  locale,
  t,
  onOpenChange,
  onTriage,
  onSaveAssessments,
  onEscalate,
  onReaffirm,
  onOverturn,
}: LeakageCaseDrawerProps) {
  const [triageOpen, setTriageOpen] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);

  const canEscalateNow =
    canEscalate &&
    dossier !== null &&
    dossier.caseItem.status === 'UNDER_REVIEW' &&
    dossier.activeInspection === null;

  const canShowTriageBtn =
    canTriage &&
    dossier !== null &&
    dossier.allowedTransitions.some((s) => s !== 'ESCALATED_TO_INSPECTION');

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          title={
            dossier
              ? `${t.leakageIntelligence.dossier.title}: ${dossier.caseItem.zoneCode}`
              : t.leakageIntelligence.dossier.title
          }
          description={
            dossier
              ? `${t.leakageIntelligence.anomalyTypes[dossier.caseItem.anomalyType]} · v${dossier.caseItem.rowVersion} · ${t.origins[dossier.caseItem.dataOrigin]}`
              : undefined
          }
          closeLabel={t.leakageIntelligence.actions.close}
          size="lg"
        >
          {loading || !dossier ? (
            <div className="py-10 text-center text-sm text-ink-muted">
              {t.leakageIntelligence.common.loadingDossier}
            </div>
          ) : (
            <div className="space-y-4">
              {dossier.provenance.hasSyntheticData ? (
                <div className="rounded-sm border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-fg">
                  {t.leakageIntelligence.banners.synthetic}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border-subtle bg-surface-subtle p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={dossier.caseItem.isConfirmedLeak ? 'success' : 'neutral'}>
                    {t.leakageIntelligence.anomalyStatuses[dossier.caseItem.status]}
                  </Badge>
                  <Badge tone="provenance">
                    {locale === 'ta' ? dossier.caseItem.zoneNameTa : dossier.caseItem.zoneNameEn}
                  </Badge>
                  {dossier.caseItem.priorityScore !== null ? (
                    <Badge tone="info">
                      {t.leakageIntelligence.priority.label}{' '}
                      {dossier.caseItem.priorityScore.toFixed(1)}{' '}
                      {dossier.caseItem.priorityBand
                        ? `(${t.leakageIntelligence.severityBands[dossier.caseItem.priorityBand]})`
                        : ''}
                    </Badge>
                  ) : null}
                  {dossier.caseItem.confidenceScore !== null ? (
                    <Badge tone="neutral">
                      {t.leakageIntelligence.priority.confidenceLabel}{' '}
                      {dossier.caseItem.confidenceScore.toFixed(0)}{' '}
                      {dossier.caseItem.confidenceBand
                        ? `(${t.leakageIntelligence.severityBands[dossier.caseItem.confidenceBand]})`
                        : ''}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canShowTriageBtn ? (
                    <Button size="sm" variant="primary" onClick={() => setTriageOpen(true)}>
                      {t.leakageIntelligence.actions.triage}
                    </Button>
                  ) : null}
                  {canEscalateNow ? (
                    <Button size="sm" variant="secondary" onClick={() => setEscalateOpen(true)}>
                      {t.leakageIntelligence.actions.escalate}
                    </Button>
                  ) : null}
                </div>
              </div>

              {dossier.priorityFactors ? (
                <div className="rounded-sm border border-border-default p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold uppercase tracking-wide text-civic-navy">
                      {t.leakageIntelligence.dossier.priorityBreakdown}
                    </h4>
                    <span className="text-ink-muted">{dossier.priorityFactors.version}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div>
                      {t.leakageIntelligence.priority.anomaly}:{' '}
                      <strong>{dossier.priorityFactors.sAnomaly}</strong> / 35
                    </div>
                    <div>
                      {t.leakageIntelligence.priority.loss}:{' '}
                      <strong>{dossier.priorityFactors.sLoss}</strong> / 25
                    </div>
                    <div>
                      {t.leakageIntelligence.priority.balance}:{' '}
                      <strong>{dossier.priorityFactors.sBalance}</strong> / 20
                    </div>
                    <div>
                      {t.leakageIntelligence.priority.asset}:{' '}
                      <strong>{dossier.priorityFactors.sAsset}</strong> / 10
                    </div>
                    <div>
                      {t.leakageIntelligence.priority.persistence}:{' '}
                      <strong>{dossier.priorityFactors.sPersistence}</strong> / 10
                    </div>
                  </div>
                  <div className="border-t border-border-subtle pt-2 text-ink-secondary flex flex-wrap gap-3">
                    <span>
                      {t.leakageIntelligence.priority.subtotal}:{' '}
                      <strong>{dossier.priorityFactors.subtotal}</strong>
                    </span>
                    <span>
                      {t.leakageIntelligence.dossier.uncertaintyPenalties}:{' '}
                      <strong>-{dossier.priorityFactors.pUncertainty}</strong>
                    </span>
                    {dossier.priorityFactors.priorityCapApplied ? (
                      <Badge tone="warning" icon={<ShieldAlert className="h-3 w-3" />}>
                        {t.leakageIntelligence.caps[dossier.priorityFactors.priorityCapApplied]}
                      </Badge>
                    ) : null}
                    {dossier.priorityFactors.confidenceCapApplied ? (
                      <Badge tone="warning">
                        {t.leakageIntelligence.caps[dossier.priorityFactors.confidenceCapApplied]}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-sm border border-border-default p-3 space-y-1">
                  <h4 className="font-semibold uppercase tracking-wide text-civic-navy">
                    {t.leakageIntelligence.dossier.balanceContext}
                  </h4>
                  <div>
                    {t.leakageIntelligence.fields.status}:{' '}
                    <strong>
                      {t.leakageIntelligence.balanceStatuses[dossier.balanceContext.status]}
                    </strong>
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.basis}:{' '}
                    <strong>
                      {t.leakageIntelligence.calculationBases[dossier.balanceContext.calculationBasis]}
                    </strong>
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.siv}:{' '}
                    {dossier.balanceContext.sivMld !== null
                      ? `${dossier.balanceContext.sivMld.toFixed(2)} MLD`
                      : '—'}
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.residualRealLoss}:{' '}
                    {dossier.balanceContext.estimatedResidualRealLossKl !== null
                      ? `${dossier.balanceContext.estimatedResidualRealLossKl.toFixed(1)} kL`
                      : '—'}
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.completeness}:{' '}
                    {dossier.balanceContext.dataCompletenessPct !== null
                      ? `${dossier.balanceContext.dataCompletenessPct.toFixed(1)}%`
                      : '—'}
                  </div>
                </div>

                <div className="rounded-sm border border-border-default p-3 space-y-1">
                  <h4 className="font-semibold uppercase tracking-wide text-civic-navy">
                    {t.leakageIntelligence.dossier.assetContext}
                  </h4>
                  <div>
                    {t.leakageIntelligence.fields.pipe}:{' '}
                    <strong>{dossier.assetContext.segmentCode ?? '—'}</strong> (
                    {dossier.assetContext.material ?? '—'})
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.installed}:{' '}
                    {dossier.assetContext.installedYear ?? '—'} ·{' '}
                    {t.leakageIntelligence.fields.condition}:{' '}
                    {dossier.assetContext.conditionScore ?? '—'}
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.meter}:{' '}
                    <strong>
                      {dossier.assetContext.meterCode ?? t.leakageIntelligence.common.zoneLevel}
                    </strong>
                  </div>
                  <div>
                    {t.leakageIntelligence.fields.meterStatus}:{' '}
                    <strong>
                      {dossier.assetContext.meterStatus
                        ? t.leakageIntelligence.meterStatuses[dossier.assetContext.meterStatus]
                        : '—'}
                    </strong>
                  </div>
                  <div className="text-ink-secondary">
                    {t.leakageIntelligence.fields.lastCalibrated}:{' '}
                    {dossier.assetContext.lastCalibratedAt ?? '—'}
                  </div>
                </div>
              </div>

              <IncidentAssetLinkPanel
                incidentType="LEAKAGE"
                incidentRef={dossier.caseItem.id}
                actorRole={actorRole}
                t={t}
              />

              <AssessmentEditor
                assessments={dossier.assessments}
                locked={dossier.assessmentsLocked}
                canEdit={canTriage}
                t={t}
                onSave={onSaveAssessments}
              />

              <ConflictReviewPanel
                conflicts={dossier.conflicts}
                canEdit={canTriage}
                t={t}
                onReaffirm={onReaffirm}
                onOverturn={onOverturn}
              />

              <div className="rounded-sm border border-border-default p-4 text-xs space-y-3">
                <h4 className="font-semibold uppercase tracking-wide text-civic-navy">
                  {t.leakageIntelligence.dossier.inspectionsTitle}
                </h4>
                {dossier.linkedInspections.length === 0 ? (
                  <p className="text-ink-muted">{t.leakageIntelligence.dossier.noInspections}</p>
                ) : (
                  <div className="space-y-3">
                    {dossier.linkedInspections.map((insp) => (
                      <div key={insp.id} className="rounded-sm border border-border-subtle p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">
                            {insp.workOrderCode} — {insp.title}
                          </span>
                          <Badge tone={insp.isActive ? 'warning' : 'neutral'}>
                            {t.leakageIntelligence.inspectionStatuses[insp.status]}
                          </Badge>
                        </div>
                        {insp.observations.length > 0 ? (
                          <div className="space-y-1.5 border-t border-border-subtle pt-2">
                            <div className="font-medium text-ink-muted">
                              {t.leakageIntelligence.dossier.observationsTitle}
                            </div>
                            {insp.observations.map((obs) => (
                              <div key={obs.id} className="rounded-sm bg-surface-subtle p-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium text-ink-primary">
                                    {t.leakageIntelligence.causeCategories[obs.observedCause]}
                                  </span>
                                  <span className="text-[11px] text-ink-muted">
                                    {obs.serverReceivedAt.slice(0, 19).replace('T', ' ')}Z
                                  </span>
                                </div>
                                <p className="mt-0.5 text-ink-secondary">{obs.notes}</p>
                                {obs.clockSkewWarning ? (
                                  <p className="mt-1 flex items-center gap-1 text-[11px] text-status-warning-fg">
                                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{t.leakageIntelligence.dossier.clockSkewNotice}</span>
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-sm border border-border-default p-4 text-xs space-y-2">
                <h4 className="font-semibold uppercase tracking-wide text-civic-navy">
                  {t.leakageIntelligence.dossier.auditTimeline}
                </h4>
                {dossier.auditTimeline.length === 0 ? (
                  <p className="text-ink-muted">{t.leakageIntelligence.common.noAuditEntries}</p>
                ) : (
                  <ul className="divide-y divide-border-subtle">
                    {dossier.auditTimeline.map((aud) => (
                      <li key={aud.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                        <span className="font-medium text-ink-primary">
                          {(t.leakageIntelligence.auditActions as Record<string, string>)[aud.action] ??
                            aud.action}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {aud.actorRoleSnapshot ?? t.leakageIntelligence.common.system} ·{' '}
                          {aud.occurredAt.slice(0, 19).replace('T', ' ')}Z
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {dossier ? (
        <TriageActionDialog
          open={triageOpen}
          dossier={dossier}
          t={t}
          onOpenChange={setTriageOpen}
          onSubmit={onTriage}
        />
      ) : null}

      {dossier ? (
        <EscalateDialog
          open={escalateOpen}
          defaultTitle={`${t.leakageIntelligence.common.inspectPrefix} ${dossier.caseItem.zoneCode} — ${t.leakageIntelligence.anomalyTypes[dossier.caseItem.anomalyType]}`}
          t={t}
          onOpenChange={setEscalateOpen}
          onSubmit={onEscalate}
        />
      ) : null}
    </>
  );
}

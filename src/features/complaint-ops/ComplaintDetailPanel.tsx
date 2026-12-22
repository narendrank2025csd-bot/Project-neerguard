import { useState, type FormEvent } from 'react';
import {
  COMPLAINT_PRIORITIES,
  COMPLAINT_TRANSITIONS,
  CORRECTIVE_ACTION_STATUSES,
  INFRASTRUCTURE_CONDITIONS,
  isReasonRequiredForStatus,
  type AssignComplaintInput,
  type ComplaintDepartmentOptionDto,
  type ComplaintPriority,
  type ComplaintStatus,
  type CorrectiveActionStatus,
  type InfrastructureCondition,
  type InternalComplaintDto,
  type RecordCorrectiveActionInput,
  type RecordInvestigationInput,
  type TransitionComplaintInput,
  type VerifyCorrectiveActionInput,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale, UserRole } from '../../../shared/enums.ts';
import { PERMISSIONS, hasPermission } from '../../../shared/permissions.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { ApiClientError } from '../../lib/api-client.ts';
import { IncidentAssetLinkPanel } from '../infrastructure-intelligence/IncidentAssetLinkPanel.tsx';
import { ComplaintPriorityIndicator, ComplaintStatusBadge } from './ComplaintStatusBadge.tsx';

type DetailTab = 'overview' | 'assignment' | 'investigation' | 'corrective' | 'audit';

export interface ComplaintDetailPanelProps {
  complaint: InternalComplaintDto;
  departments: readonly ComplaintDepartmentOptionDto[];
  actorUserId: string;
  actorRole: UserRole | null;
  locale: SupportedLocale;
  t: Messages;
  onUpdated: (updated: InternalComplaintDto) => void;
  onRefreshList: () => void;
  onTransition: (reference: string, input: TransitionComplaintInput) => Promise<InternalComplaintDto>;
  onAssign: (reference: string, input: AssignComplaintInput) => Promise<InternalComplaintDto>;
  onRecordInvestigation: (
    reference: string,
    input: RecordInvestigationInput,
  ) => Promise<InternalComplaintDto>;
  onRecordAction: (
    reference: string,
    input: RecordCorrectiveActionInput,
  ) => Promise<InternalComplaintDto>;
  onVerifyAction: (
    reference: string,
    actionId: string,
    input: VerifyCorrectiveActionInput,
  ) => Promise<InternalComplaintDto>;
}

function canRoleExecuteTransition(role: UserRole | null, target: ComplaintStatus): boolean {
  switch (target) {
    case 'UNDER_REVIEW':
    case 'ACCEPTED':
    case 'REJECTED':
      return (
        hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN) ||
        hasPermission(role, PERMISSIONS.INSPECTIONS_CLOSE)
      );
    case 'ASSIGNED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN);
    case 'INVESTIGATION_IN_PROGRESS':
    case 'ACTION_REQUIRED':
      return (
        hasPermission(role, PERMISSIONS.INSPECTIONS_EXECUTE) ||
        hasPermission(role, PERMISSIONS.INSPECTIONS_ASSIGN)
      );
    case 'RESOLVED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_VERIFY);
    case 'CLOSED':
      return hasPermission(role, PERMISSIONS.INSPECTIONS_CLOSE);
    default:
      return false;
  }
}

export function ComplaintDetailPanel({
  complaint,
  departments,
  actorUserId,
  actorRole,
  locale,
  t,
  onUpdated,
  onRefreshList,
  onTransition,
  onAssign,
  onRecordInvestigation,
  onRecordAction,
  onVerifyAction,
}: ComplaintDetailPanelProps) {
  const dt = t.complaintOps.detail;
  const [tab, setTab] = useState<DetailTab>('overview');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err' | 'conflict'; text: string } | null>(
    null,
  );

  // Transition form state
  const [reason, setReason] = useState('');
  const [publicNoteEn, setPublicNoteEn] = useState('');
  const [internalRemarks, setInternalRemarks] = useState('');

  // Assignment form state
  const [departmentCode, setDepartmentCode] = useState(
    complaint.assignedDepartmentCode ?? departments[0]?.code ?? 'TWAD_FIELD_RESP',
  );
  const [officerName, setOfficerName] = useState(complaint.assignedOfficerName ?? '');
  const [priority, setPriority] = useState<ComplaintPriority>(complaint.priority);
  const [assignmentNote, setAssignmentNote] = useState('');

  // Investigation form state
  const [inspectionDate, setInspectionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [condition, setCondition] = useState<InfrastructureCondition>('FAIR');
  const [problemVerified, setProblemVerified] = useState(true);
  const [findings, setFindings] = useState('');
  const [recommendedAction, setRecommendedAction] = useState('');
  const [officerRemarks, setOfficerRemarks] = useState('');
  const [evidenceName, setEvidenceName] = useState('');

  // Corrective action form state
  const [actionDescription, setActionDescription] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [completionDate, setCompletionDate] = useState('');
  const [workStatus, setWorkStatus] = useState<CorrectiveActionStatus>('IN_PROGRESS');
  const [actionRemarks, setActionRemarks] = useState('');

  // Verification form state per action
  const [verifyDrafts, setVerifyDrafts] = useState<
    Record<string, { outcome: 'VERIFIED' | 'REWORK_REQUIRED'; notes: string }>
  >({});

  const canAssign = hasPermission(actorRole, PERMISSIONS.INSPECTIONS_ASSIGN);
  const canExecute =
    hasPermission(actorRole, PERMISSIONS.INSPECTIONS_EXECUTE) ||
    hasPermission(actorRole, PERMISSIONS.INSPECTIONS_ASSIGN);
  const canVerify = hasPermission(actorRole, PERMISSIONS.INSPECTIONS_VERIFY);

  const allowedTransitions = COMPLAINT_TRANSITIONS[complaint.status].filter((target) =>
    canRoleExecuteTransition(actorRole, target),
  );

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(locale === 'ta' ? 'ta-IN' : 'en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const runMutation = async (fn: () => Promise<InternalComplaintDto>, onSuccess?: () => void) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await fn();
      onUpdated(updated);
      onSuccess?.();
      setFeedback({ kind: 'ok', text: dt.actionSuccess });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'VERSION_CONFLICT') {
        setFeedback({ kind: 'conflict', text: dt.conflictBanner });
        onRefreshList();
      } else {
        setFeedback({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to update complaint.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (targetStatus: ComplaintStatus) => {
    if (isReasonRequiredForStatus(targetStatus) && reason.trim().length < 5) {
      setFeedback({ kind: 'err', text: dt.reasonLabel });
      return;
    }
    await runMutation(
      () =>
        onTransition(complaint.referenceNumber, {
          targetStatus,
          reason: reason.trim() || undefined,
          publicNoteEn: publicNoteEn.trim() || undefined,
          internalRemarks: internalRemarks.trim() || undefined,
          expectedVersion: complaint.rowVersion,
        }),
      () => {
        setReason('');
        setPublicNoteEn('');
        setInternalRemarks('');
      },
    );
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runMutation(
      () =>
        onAssign(complaint.referenceNumber, {
          departmentCode,
          assignedOfficerName: officerName.trim() || undefined,
          priority,
          assignmentNote: assignmentNote.trim() || undefined,
          expectedVersion: complaint.rowVersion,
        }),
      () => setAssignmentNote(''),
    );
  };

  const handleInvestigationSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runMutation(
      () =>
        onRecordInvestigation(complaint.referenceNumber, {
          inspectionDate,
          findings: findings.trim(),
          problemVerified,
          infrastructureCondition: condition,
          recommendedAction: recommendedAction.trim(),
          officerRemarks: officerRemarks.trim() || undefined,
          evidenceName: evidenceName.trim() || undefined,
          expectedVersion: complaint.rowVersion,
        }),
      () => {
        setFindings('');
        setRecommendedAction('');
        setOfficerRemarks('');
        setEvidenceName('');
      },
    );
  };

  const handleActionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runMutation(
      () =>
        onRecordAction(complaint.referenceNumber, {
          actionDescription: actionDescription.trim(),
          startDate,
          completionDate: completionDate.trim() || undefined,
          workStatus,
          remarks: actionRemarks.trim() || undefined,
          expectedVersion: complaint.rowVersion,
        }),
      () => {
        setActionDescription('');
        setCompletionDate('');
        setActionRemarks('');
      },
    );
  };

  const handleVerifySubmit = async (actionId: string) => {
    const draft = verifyDrafts[actionId] ?? { outcome: 'VERIFIED' as const, notes: '' };
    if (draft.notes.trim().length < 5) {
      setFeedback({ kind: 'err', text: dt.verifyNotesLabel });
      return;
    }
    await runMutation(() =>
      onVerifyAction(complaint.referenceNumber, actionId, {
        outcome: draft.outcome,
        verificationNotes: draft.notes.trim(),
        expectedVersion: complaint.rowVersion,
      }),
    );
  };

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'overview', label: dt.tabs.overview },
    { id: 'assignment', label: dt.tabs.assignment },
    { id: 'investigation', label: dt.tabs.investigation },
    { id: 'corrective', label: dt.tabs.corrective },
    { id: 'audit', label: dt.tabs.audit },
  ];

  return (
    <section className="rounded-md border border-border-subtle bg-surface-card">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-mono text-lg font-semibold text-civic-navy tabular-nums">
              {complaint.referenceNumber}
            </h2>
            <ComplaintStatusBadge status={complaint.status} t={t} />
            <ComplaintPriorityIndicator priority={complaint.priority} t={t} />
            {complaint.isOverdue ? (
              <span className="text-xs font-semibold text-status-danger-fg">
                {t.complaintOps.table.overdueTag}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-ink-muted">
            {t.portal.categories[complaint.category]} ·{' '}
            {locale === 'ta' ? complaint.districtNameTa : complaint.districtNameEn} · {dt.version}{' '}
            <span className="font-mono tabular-nums">v{complaint.rowVersion}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span
            className={
              complaint.hasRecordedInspection
                ? 'font-medium text-status-success-fg'
                : 'font-medium text-status-warning-fg'
            }
          >
            {complaint.hasRecordedInspection ? dt.inspectionRecorded : dt.inspectionMissing}
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={
              complaint.hasVerifiedCorrectiveAction
                ? 'font-medium text-status-success-fg'
                : 'text-ink-muted'
            }
          >
            {complaint.hasVerifiedCorrectiveAction ? dt.actionVerified : dt.actionNotVerified}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-border-subtle bg-surface-subtle px-3">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setFeedback(null);
            }}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-water-teal text-civic-navy'
                : 'border-transparent text-ink-muted hover:text-ink-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="space-y-5 p-5">
        {feedback ? (
          <div
            role="alert"
            className={`rounded-sm border px-4 py-2.5 text-xs ${
              feedback.kind === 'ok'
                ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
                : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {tab === 'overview' ? (
          <div className="space-y-6">
            <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-ink-muted">{dt.submitted}</dt>
                <dd className="mt-1 font-medium text-ink-primary tabular-nums">
                  {formatDateTime(complaint.submittedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">{dt.dueAt}</dt>
                <dd className="mt-1 font-medium text-ink-primary tabular-nums">
                  {formatDateTime(complaint.dueAt)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">{dt.location}</dt>
                <dd className="mt-1 font-medium text-ink-primary">{complaint.location}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">{dt.officer}</dt>
                <dd className="mt-1 font-medium text-ink-primary">
                  {complaint.assignedOfficerName ?? dt.unassignedOfficer}
                </dd>
              </div>
            </dl>

            <div className="space-y-1 border-t border-border-subtle pt-4">
              <p className="text-xs font-medium text-ink-muted">{dt.description}</p>
              <p className="text-sm leading-relaxed text-ink-primary">{complaint.description}</p>
            </div>

            <IncidentAssetLinkPanel
              incidentType="COMPLAINT"
              incidentRef={complaint.referenceNumber}
              actorRole={actorRole}
              t={t}
            />

            {/* Lifecycle Transitions */}
            <div className="space-y-3 border-t border-border-subtle pt-4">
              <div>
                <h3 className="text-sm font-semibold text-civic-navy">{dt.transitionTitle}</h3>
                <p className="text-xs text-ink-muted">{dt.transitionHint}</p>
              </div>

              {allowedTransitions.length === 0 ? (
                <p className="text-xs text-ink-muted">{dt.noTransitions}</p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label={dt.reasonLabel}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={dt.reasonPlaceholder}
                    />
                    <Input
                      label={dt.publicNoteLabel}
                      value={publicNoteEn}
                      onChange={(e) => setPublicNoteEn(e.target.value)}
                      placeholder={dt.publicNotePlaceholder}
                    />
                  </div>
                  <Input
                    label={dt.internalRemarkLabel}
                    value={internalRemarks}
                    onChange={(e) => setInternalRemarks(e.target.value)}
                    placeholder={dt.internalRemarkPlaceholder}
                  />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {allowedTransitions.map((target) => (
                      <Button
                        key={target}
                        variant={
                          target === 'REJECTED'
                            ? 'danger'
                            : target === 'RESOLVED' || target === 'CLOSED'
                              ? 'primary'
                              : 'outline'
                        }
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleTransition(target)}
                      >
                        {t.portal.statuses[target]}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Public Citizen Tracking Preview */}
            <div className="space-y-2 border-t border-border-subtle pt-4">
              <h3 className="text-sm font-semibold text-civic-navy">{dt.publicPreviewTitle}</h3>
              <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                {complaint.publicUpdates.map((u) => (
                  <li key={u.id} className="py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 text-ink-muted">
                      <span className="font-semibold text-civic-navy">
                        {t.portal.milestones[u.milestoneKey]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(u.updatedAt)}</span>
                    </div>
                    <p className="mt-1 text-ink-secondary">
                      {locale === 'ta' ? u.noteTa : u.noteEn}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : null}

        {tab === 'assignment' ? (
          <div className="space-y-6">
            {canAssign ? (
              <form
                onSubmit={(e) => void handleAssignSubmit(e)}
                className="space-y-4 rounded-sm border border-border-subtle bg-surface-subtle p-4"
              >
                <h3 className="text-sm font-semibold text-civic-navy">{dt.assignTitle}</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Select
                    label={dt.deptLabel}
                    value={departmentCode}
                    onValueChange={setDepartmentCode}
                    options={departments.map((d) => ({
                      value: d.code,
                      label: locale === 'ta' ? d.nameTa : d.nameEn,
                    }))}
                  />
                  <Select
                    label={dt.priorityLabel}
                    value={priority}
                    onValueChange={(v) => setPriority(v as ComplaintPriority)}
                    options={COMPLAINT_PRIORITIES.map((p) => ({
                      value: p,
                      label: t.complaintOps.priorities[p],
                    }))}
                  />
                  <Input
                    label={dt.officerLabel}
                    value={officerName}
                    onChange={(e) => setOfficerName(e.target.value)}
                    placeholder={dt.officerPlaceholder}
                  />
                </div>
                <Input
                  label={dt.assignNoteLabel}
                  value={assignmentNote}
                  onChange={(e) => setAssignmentNote(e.target.value)}
                  placeholder={dt.assignNotePlaceholder}
                />
                <Button type="submit" variant="primary" size="sm" loading={busy}>
                  {complaint.assignments.length > 0 ? dt.reassignSubmit : dt.assignSubmit}
                </Button>
              </form>
            ) : (
              <p className="text-xs text-ink-muted">{dt.permissionReadOnly}</p>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-civic-navy">{dt.assignHistoryTitle}</h3>
              {complaint.assignments.length === 0 ? (
                <p className="text-xs text-ink-muted">{dt.noAssignments}</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {complaint.assignments.map((a) => (
                    <li key={a.id} className="space-y-1 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 text-ink-muted">
                        <span className="font-semibold text-civic-navy">
                          {locale === 'ta' ? a.departmentNameTa : a.departmentNameEn}
                        </span>
                        <span aria-hidden="true">·</span>
                        <ComplaintPriorityIndicator priority={a.priority} t={t} />
                        {a.isReassignment ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-status-info-fg font-medium">
                              {dt.reassignedTag}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDateTime(a.assignedAt)}</span>
                      </div>
                      {a.assignedOfficerName ? (
                        <p className="text-ink-primary">
                          {dt.officer}: {a.assignedOfficerName}
                        </p>
                      ) : null}
                      {a.assignmentNote ? (
                        <p className="text-ink-secondary">{a.assignmentNote}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'investigation' ? (
          <div className="space-y-6">
            {canExecute ? (
              <form
                onSubmit={(e) => void handleInvestigationSubmit(e)}
                className="space-y-4 rounded-sm border border-border-subtle bg-surface-subtle p-4"
              >
                <h3 className="text-sm font-semibold text-civic-navy">{dt.invTitle}</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    type="date"
                    label={dt.invDateLabel}
                    value={inspectionDate}
                    onChange={(e) => setInspectionDate(e.target.value)}
                    required
                  />
                  <Select
                    label={dt.invConditionLabel}
                    value={condition}
                    onValueChange={(v) => setCondition(v as InfrastructureCondition)}
                    options={INFRASTRUCTURE_CONDITIONS.map((c) => ({
                      value: c,
                      label: t.complaintOps.conditions[c],
                    }))}
                  />
                  <Input
                    label={dt.invEvidenceLabel}
                    value={evidenceName}
                    onChange={(e) => setEvidenceName(e.target.value)}
                    placeholder="site_check.jpg"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-primary">
                  <input
                    type="checkbox"
                    checked={problemVerified}
                    onChange={(e) => setProblemVerified(e.target.checked)}
                    className="h-4 w-4 accent-water-teal"
                  />
                  {dt.invVerifiedLabel}
                </label>
                <Input
                  label={dt.invFindingsLabel}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder={dt.invFindingsPlaceholder}
                  required
                />
                <Input
                  label={dt.invRecommendLabel}
                  value={recommendedAction}
                  onChange={(e) => setRecommendedAction(e.target.value)}
                  placeholder={dt.invRecommendPlaceholder}
                  required
                />
                <Input
                  label={dt.invRemarksLabel}
                  value={officerRemarks}
                  onChange={(e) => setOfficerRemarks(e.target.value)}
                />
                <Button type="submit" variant="primary" size="sm" loading={busy}>
                  {dt.invSubmit}
                </Button>
              </form>
            ) : (
              <p className="text-xs text-ink-muted">{dt.permissionReadOnly}</p>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-civic-navy">{dt.invHistoryTitle}</h3>
              {complaint.investigations.length === 0 ? (
                <p className="text-xs text-ink-muted">{dt.noInvestigations}</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {complaint.investigations.map((inv) => (
                    <li key={inv.id} className="space-y-1.5 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 text-ink-muted">
                        <span className="font-semibold text-civic-navy tabular-nums">
                          {inv.inspectionDate.slice(0, 10)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t.complaintOps.conditions[inv.infrastructureCondition]}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            inv.problemVerified
                              ? 'text-status-success-fg font-medium'
                              : 'text-status-warning-fg font-medium'
                          }
                        >
                          {inv.problemVerified ? dt.inspectionRecorded : dt.inspectionMissing}
                        </span>
                      </div>
                      <p className="text-sm text-ink-primary">{inv.findings}</p>
                      <p className="text-ink-secondary">{inv.recommendedAction}</p>
                      {inv.officerRemarks ? (
                        <p className="text-ink-muted">{inv.officerRemarks}</p>
                      ) : null}
                      {inv.evidenceName ? (
                        <p className="font-mono text-ink-muted">{inv.evidenceName}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'corrective' ? (
          <div className="space-y-6">
            {canExecute ? (
              <form
                onSubmit={(e) => void handleActionSubmit(e)}
                className="space-y-4 rounded-sm border border-border-subtle bg-surface-subtle p-4"
              >
                <h3 className="text-sm font-semibold text-civic-navy">{dt.actTitle}</h3>
                <Input
                  label={dt.actDescLabel}
                  value={actionDescription}
                  onChange={(e) => setActionDescription(e.target.value)}
                  placeholder={dt.actDescPlaceholder}
                  required
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    type="date"
                    label={dt.actStartLabel}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                  <Input
                    type="date"
                    label={dt.actEndLabel}
                    value={completionDate}
                    onChange={(e) => setCompletionDate(e.target.value)}
                  />
                  <Select
                    label={dt.actStatusLabel}
                    value={workStatus}
                    onValueChange={(v) => setWorkStatus(v as CorrectiveActionStatus)}
                    options={CORRECTIVE_ACTION_STATUSES.map((s) => ({
                      value: s,
                      label: t.complaintOps.workStatuses[s],
                    }))}
                  />
                </div>
                <Input
                  label={dt.actRemarksLabel}
                  value={actionRemarks}
                  onChange={(e) => setActionRemarks(e.target.value)}
                />
                <Button type="submit" variant="primary" size="sm" loading={busy}>
                  {dt.actSubmit}
                </Button>
              </form>
            ) : (
              <p className="text-xs text-ink-muted">{dt.permissionReadOnly}</p>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-civic-navy">{dt.actHistoryTitle}</h3>
              {complaint.correctiveActions.length === 0 ? (
                <p className="text-xs text-ink-muted">{dt.noActions}</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {complaint.correctiveActions.map((act) => {
                    const draft = verifyDrafts[act.id] ?? { outcome: 'VERIFIED' as const, notes: '' };
                    const isSelfRecorded = act.recordedByUserId === actorUserId;

                    return (
                      <li key={act.id} className="space-y-2 py-3 text-xs">
                        <div className="flex flex-wrap items-center gap-x-2 text-ink-muted">
                          <span className="font-semibold text-civic-navy">
                            {t.complaintOps.workStatuses[act.workStatus]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{act.startDate.slice(0, 10)}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              act.verificationOutcome === 'VERIFIED'
                                ? 'text-status-success-fg font-semibold'
                                : act.verificationOutcome === 'REWORK_REQUIRED'
                                  ? 'text-status-danger-fg font-semibold'
                                  : 'text-status-warning-fg font-medium'
                            }
                          >
                            {t.complaintOps.verificationOutcomes[act.verificationOutcome]}
                          </span>
                        </div>
                        <p className="text-sm text-ink-primary">{act.actionDescription}</p>
                        {act.remarks ? <p className="text-ink-secondary">{act.remarks}</p> : null}
                        {act.verificationNotes ? (
                          <p className="text-ink-muted">{act.verificationNotes}</p>
                        ) : null}

                        {canVerify && act.verificationOutcome !== 'VERIFIED' ? (
                          <div className="mt-2 space-y-2 rounded-sm border border-border-subtle bg-surface-subtle p-3">
                            <p className="font-semibold text-civic-navy">{dt.verifyTitle}</p>
                            {isSelfRecorded ? (
                              <p className="text-status-warning-fg">{dt.selfVerifyNote}</p>
                            ) : (
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                                <div className="sm:w-44">
                                  <Select
                                    label={dt.verifyOutcomeLabel}
                                    value={draft.outcome}
                                    onValueChange={(v) =>
                                      setVerifyDrafts((prev) => ({
                                        ...prev,
                                        [act.id]: {
                                          ...draft,
                                          outcome: v as 'VERIFIED' | 'REWORK_REQUIRED',
                                        },
                                      }))
                                    }
                                    options={[
                                      {
                                        value: 'VERIFIED',
                                        label: t.complaintOps.verificationOutcomes.VERIFIED,
                                      },
                                      {
                                        value: 'REWORK_REQUIRED',
                                        label: t.complaintOps.verificationOutcomes.REWORK_REQUIRED,
                                      },
                                    ]}
                                  />
                                </div>
                                <div className="flex-1">
                                  <Input
                                    label={dt.verifyNotesLabel}
                                    value={draft.notes}
                                    onChange={(e) =>
                                      setVerifyDrafts((prev) => ({
                                        ...prev,
                                        [act.id]: { ...draft, notes: e.target.value },
                                      }))
                                    }
                                    placeholder={dt.verifyNotesPlaceholder}
                                  />
                                </div>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleVerifySubmit(act.id)}
                                >
                                  {dt.verifySubmit}
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'audit' ? (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-civic-navy">{dt.auditTitle}</h3>
            {complaint.auditTrail.length === 0 ? (
              <p className="text-xs text-ink-muted">{dt.auditEmpty}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-default text-ink-muted">
                      <th className="py-2 pr-3 font-medium">Time</th>
                      <th className="py-2 pr-3 font-medium">Actor</th>
                      <th className="py-2 pr-3 font-medium">Action</th>
                      <th className="py-2 pr-3 font-medium">Transition</th>
                      <th className="py-2 font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {complaint.auditTrail.map((evt) => (
                      <tr key={evt.id}>
                        <td className="py-2 pr-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                          {formatDateTime(evt.timestamp)}
                        </td>
                        <td className="py-2 pr-3 text-ink-primary whitespace-nowrap">
                          {evt.actorRole}
                        </td>
                        <td className="py-2 pr-3 font-mono text-civic-navy">{evt.action}</td>
                        <td className="py-2 pr-3 font-mono text-ink-secondary whitespace-nowrap">
                          {evt.previousState ?? '—'} → {evt.newState ?? '—'}
                        </td>
                        <td className="py-2 text-ink-secondary">{evt.reason ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

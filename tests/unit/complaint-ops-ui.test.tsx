// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLAINT_DEPARTMENTS,
  type InternalComplaintDto,
} from '../../shared/citizen-portal.ts';
import { ComplaintDetailPanel } from '../../src/features/complaint-ops/ComplaintDetailPanel.tsx';
import { ComplaintOpsMetricsStrip } from '../../src/features/complaint-ops/ComplaintOpsMetricsStrip.tsx';
import { getMessages } from '../../src/i18n/index.ts';

afterEach(() => {
  cleanup();
});

const SAMPLE_INTERNAL: InternalComplaintDto = {
  referenceNumber: 'NG-TN-2026-1001',
  category: 'WATER_LEAKAGE',
  districtCode: 'TN-CHE',
  districtNameEn: 'Chennai',
  districtNameTa: 'சென்னை',
  location: 'MS Koil Street, Royapuram North',
  description: 'Persistent seepage near junction valve.',
  status: 'ACTION_REQUIRED',
  priority: 'HIGH',
  assignedDepartmentCode: 'CMWSSB_ZONE_5',
  assignedDepartmentEn: 'CMWSSB Zone V Maintenance',
  assignedDepartmentTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
  assignedOfficerName: 'K. Murugan',
  dueAt: '2026-12-23T06:40:00Z',
  isOverdue: false,
  submittedAt: '2026-12-19T06:40:00Z',
  updatedAt: '2026-12-21T04:15:00Z',
  attachmentName: 'valve.jpg',
  rowVersion: 4,
  dataOrigin: 'SYNTHETIC_DEMO',
  hasRecordedInspection: true,
  hasVerifiedCorrectiveAction: false,
  publicUpdates: [
    {
      id: 'upd-1',
      status: 'SUBMITTED',
      milestoneKey: 'RECEIVED',
      noteEn: 'Complaint received.',
      noteTa: 'புகார் பெறப்பட்டது.',
      updatedAt: '2026-12-19T06:40:00Z',
      actorDepartmentEn: 'NEERGUARD Citizen Desk',
      actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
    },
  ],
  assignments: [
    {
      id: 'asg-1',
      departmentCode: 'CMWSSB_ZONE_5',
      departmentNameEn: 'CMWSSB Zone V Maintenance',
      departmentNameTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
      assignedOfficerName: 'K. Murugan',
      priority: 'HIGH',
      assignmentNote: 'Check sluice valve packing',
      assignedByUserId: 'u-eng-1',
      assignedByRole: 'ENGINEER',
      assignedAt: '2026-12-19T10:00:00Z',
      isReassignment: false,
    },
  ],
  investigations: [
    {
      id: 'inv-1',
      inspectionDate: '2026-12-20T09:00:00Z',
      findings: 'Worn flange gasket detected.',
      problemVerified: true,
      infrastructureCondition: 'POOR',
      recommendedAction: 'Replace flange gasket.',
      officerRemarks: 'Pit cones placed.',
      evidenceName: 'gasket.jpg',
      evidenceMimeType: 'image/jpeg',
      evidenceSizeBytes: 204800,
      recordedByUserId: 'u-field-1',
      recordedByRole: 'FIELD_OFFICER',
      recordedAt: '2026-12-20T09:30:00Z',
    },
  ],
  correctiveActions: [
    {
      id: 'act-1',
      actionDescription: 'Replace 200mm flange gasket.',
      startDate: '2026-12-21T03:30:00Z',
      completionDate: '2026-12-21T06:00:00Z',
      workStatus: 'COMPLETED',
      remarks: 'Pressure stable.',
      recordedByUserId: 'u-field-1',
      recordedByRole: 'FIELD_OFFICER',
      recordedAt: '2026-12-21T06:15:00Z',
      verificationOutcome: 'PENDING',
      verificationNotes: null,
      verifiedByUserId: null,
      verifiedByRole: null,
      verifiedAt: null,
    },
  ],
  auditTrail: [
    {
      id: 'aud-1',
      complaintReference: 'NG-TN-2026-1001',
      actorUserId: 'u-eng-1',
      actorRole: 'ENGINEER',
      action: 'COMPLAINT_ASSIGNED',
      previousState: 'ACCEPTED',
      newState: 'ASSIGNED',
      reason: 'Assigned to Zone V',
      timestamp: '2026-12-19T10:00:00Z',
    },
  ],
};

describe('Complaint Operations Workspace UI', () => {
  it('renders derived workflow metrics strip cleanly', () => {
    const en = getMessages('en');
    render(
      <ComplaintOpsMetricsStrip
        metrics={{
          total: 4,
          newCount: 1,
          underReviewCount: 0,
          assignedCount: 1,
          inInvestigationCount: 1,
          resolvedCount: 1,
          overdueCount: 1,
        }}
        loading={false}
        t={en}
      />,
    );
    expect(screen.getByText(en.complaintOps.metrics.total)).toBeInTheDocument();
    expect(screen.getByText(en.complaintOps.metrics.overdue)).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('shows all dossier tabs, enforces read-only assignment for GOV_ADMIN, and surfaces audit trail', () => {
    const en = getMessages('en');
    const noop = vi.fn().mockResolvedValue(SAMPLE_INTERNAL);

    render(
      <ComplaintDetailPanel
        complaint={SAMPLE_INTERNAL}
        departments={COMPLAINT_DEPARTMENTS}
        actorUserId="u-gov-1"
        actorRole="GOV_ADMIN"
        locale="en"
        t={en}
        onUpdated={vi.fn()}
        onRefreshList={vi.fn()}
        onTransition={noop}
        onAssign={noop}
        onRecordInvestigation={noop}
        onRecordAction={noop}
        onVerifyAction={noop}
      />,
    );

    expect(screen.getByText('NG-TN-2026-1001')).toBeInTheDocument();
    expect(screen.getByText(en.complaintOps.detail.inspectionRecorded)).toBeInTheDocument();

    // Assignment tab is read-only for GOV_ADMIN
    fireEvent.click(screen.getByRole('button', { name: en.complaintOps.detail.tabs.assignment }));
    expect(screen.getByText(en.complaintOps.detail.permissionReadOnly)).toBeInTheDocument();

    // Audit trail tab renders immutable record
    fireEvent.click(screen.getByRole('button', { name: en.complaintOps.detail.tabs.audit }));
    expect(screen.getByText('COMPLAINT_ASSIGNED')).toBeInTheDocument();
  });

  it('allows ENGINEER to see independent verification panel and renders Tamil labels', () => {
    const ta = getMessages('ta');
    const noop = vi.fn().mockResolvedValue(SAMPLE_INTERNAL);

    render(
      <ComplaintDetailPanel
        complaint={SAMPLE_INTERNAL}
        departments={COMPLAINT_DEPARTMENTS}
        actorUserId="u-eng-2"
        actorRole="ENGINEER"
        locale="ta"
        t={ta}
        onUpdated={vi.fn()}
        onRefreshList={vi.fn()}
        onTransition={noop}
        onAssign={noop}
        onRecordInvestigation={noop}
        onRecordAction={noop}
        onVerifyAction={noop}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: ta.complaintOps.detail.tabs.corrective }));
    expect(screen.getByText(ta.complaintOps.detail.verifyTitle)).toBeInTheDocument();
    expect(screen.getByText(ta.complaintOps.detail.verifySubmit)).toBeInTheDocument();
  });
});

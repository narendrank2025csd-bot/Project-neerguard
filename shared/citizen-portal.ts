import { z } from 'zod';
import type { DataOrigin, UserRole } from './enums.ts';
import {
  LOCAL_BODY_TYPES,
  URBAN_RURAL_CLASSIFICATIONS,
  type LocalBodyType,
  type UrbanRuralClassification,
} from './tn-admin-directory.ts';

export const COMPLAINT_CATEGORIES = [
  'WATER_LEAKAGE',
  'PIPE_DAMAGE',
  'WATER_CONTAMINATION',
  'IRREGULAR_SUPPLY',
  'LOW_PRESSURE',
  'OVERFLOWING_TANK',
  'OTHER',
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

/**
 * Controlled Stage 11 complaint lifecycle states.
 */
export const COMPLAINT_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'ACCEPTED',
  'ASSIGNED',
  'INVESTIGATION_IN_PROGRESS',
  'ACTION_REQUIRED',
  'RESOLVED',
  'CLOSED',
  'REJECTED',
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const COMPLAINT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type ComplaintPriority = (typeof COMPLAINT_PRIORITIES)[number];

export const INFRASTRUCTURE_CONDITIONS = ['GOOD', 'FAIR', 'POOR', 'CRITICAL'] as const;
export type InfrastructureCondition = (typeof INFRASTRUCTURE_CONDITIONS)[number];

export const CORRECTIVE_ACTION_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'BLOCKED',
] as const;
export type CorrectiveActionStatus = (typeof CORRECTIVE_ACTION_STATUSES)[number];

export const VERIFICATION_OUTCOMES = ['PENDING', 'VERIFIED', 'REWORK_REQUIRED'] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];

export const TERMINAL_COMPLAINT_STATUSES: readonly ComplaintStatus[] = ['CLOSED', 'REJECTED'];

/**
 * Authoritative directed state machine for complaint lifecycle transitions.
 * Invalid jumps are rejected server-side with 409 INVALID_TRANSITION.
 */
export const COMPLAINT_TRANSITIONS: Readonly<Record<ComplaintStatus, readonly ComplaintStatus[]>> = {
  SUBMITTED: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['ASSIGNED', 'REJECTED'],
  ASSIGNED: ['INVESTIGATION_IN_PROGRESS', 'ACTION_REQUIRED', 'REJECTED'],
  INVESTIGATION_IN_PROGRESS: ['ACTION_REQUIRED', 'RESOLVED', 'REJECTED'],
  ACTION_REQUIRED: ['INVESTIGATION_IN_PROGRESS', 'RESOLVED', 'REJECTED'],
  RESOLVED: ['CLOSED', 'ACTION_REQUIRED'],
  CLOSED: [],
  REJECTED: [],
};

export function isComplaintTransitionAllowed(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return COMPLAINT_TRANSITIONS[from].includes(to);
}

export function isReasonRequiredForStatus(status: ComplaintStatus): boolean {
  return status === 'REJECTED' || status === 'CLOSED';
}

export function isComplaintTerminal(status: ComplaintStatus): boolean {
  return TERMINAL_COMPLAINT_STATUSES.includes(status);
}

export const WATER_AVAILABILITY_STATES = ['NORMAL', 'LIMITED', 'ALERT'] as const;
export type WaterAvailabilityState = (typeof WATER_AVAILABILITY_STATES)[number];

export const ANNOUNCEMENT_CATEGORIES = [
  'SUPPLY_INTERRUPTION',
  'MAINTENANCE',
  'EMERGENCY',
  'CONSERVATION',
] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const ANNOUNCEMENT_SEVERITIES = ['INFO', 'ADVISORY', 'URGENT'] as const;
export type AnnouncementSeverity = (typeof ANNOUNCEMENT_SEVERITIES)[number];

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB metadata cap

export interface ComplaintDepartmentOptionDto {
  code: string;
  nameEn: string;
  nameTa: string;
  districtCode: string | null;
}

export const COMPLAINT_DEPARTMENTS: readonly ComplaintDepartmentOptionDto[] = [
  {
    code: 'CMWSSB_ZONE_5',
    nameEn: 'CMWSSB Zone V Maintenance',
    nameTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
    districtCode: 'TN-CHE',
  },
  {
    code: 'CMWSSB_QUALITY',
    nameEn: 'CMWSSB Water Quality Wing',
    nameTa: 'சென்னைக் குடிநீர் தரக்கட்டுப்பாட்டுப் பிரிவு',
    districtCode: 'TN-CHE',
  },
  {
    code: 'CCMC_DISTRIBUTION',
    nameEn: 'CCMC Water Distribution Division',
    nameTa: 'கோவை மாநகராட்சி விநியோகப் பிரிவு',
    districtCode: 'TN-CBE',
  },
  {
    code: 'MCMC_TANK_OPS',
    nameEn: 'MCMC Overhead Tank Operations',
    nameTa: 'மதுரை மாநகராட்சி மேல்நிலைத் தொட்டி பிரிவு',
    districtCode: 'TN-MDU',
  },
  {
    code: 'TCMC_DISTRIBUTION',
    nameEn: 'TCMC Distribution Division',
    nameTa: 'திருச்சி மாநகராட்சி விநியோகப் பிரிவு',
    districtCode: 'TN-TRY',
  },
  {
    code: 'TWAD_FIELD_RESP',
    nameEn: 'TWAD Regional Rapid Response Unit',
    nameTa: 'தமிழ்நாடு குடிநீர் வடிகால் வாரிய விரைவுக் குழு',
    districtCode: null,
  },
];

// --- Validation Schemas ---

export const createCitizenComplaintSchema = z.object({
  category: z.enum(COMPLAINT_CATEGORIES),
  stateCode: z.string().trim().min(2).max(8).optional(),
  districtCode: z.string().trim().min(2).max(24),
  talukId: z.string().trim().max(64).optional(),
  localBodyId: z.string().trim().max(64).optional(),
  localBodyType: z.enum(LOCAL_BODY_TYPES).optional(),
  urbanRural: z.enum(URBAN_RURAL_CLASSIFICATIONS).optional(),
  wardId: z.string().trim().max(64).optional(),
  wardLabel: z.string().trim().max(60).optional(),
  localityId: z.string().trim().max(64).optional(),
  manualLocality: z.string().trim().max(160).optional(),
  addressLandmark: z.string().trim().max(240).optional(),
  location: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(1500),
  attachmentName: z.string().trim().max(180).optional(),
  attachmentMimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES).optional(),
  attachmentSizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_ATTACHMENT_SIZE_BYTES)
    .optional(),
});

export type CreateCitizenComplaintInput = z.infer<typeof createCitizenComplaintSchema>;

export const complaintOpsFilterQuerySchema = z
  .object({
    districtCode: z.string().trim().max(24).optional(),
    category: z.enum(COMPLAINT_CATEGORIES).optional(),
    status: z.enum(COMPLAINT_STATUSES).optional(),
    priority: z.enum(COMPLAINT_PRIORITIES).optional(),
    assignedDepartment: z.string().trim().max(64).optional(),
    fromDate: z.string().trim().max(32).optional(),
    toDate: z.string().trim().max(32).optional(),
    search: z.string().trim().max(80).optional(),
  })
  .strict();

export type ComplaintOpsFilterQuery = z.infer<typeof complaintOpsFilterQuerySchema>;

export const transitionComplaintSchema = z.object({
  targetStatus: z.enum(COMPLAINT_STATUSES),
  reason: z.string().trim().max(500).optional(),
  publicNoteEn: z.string().trim().max(300).optional(),
  publicNoteTa: z.string().trim().max(300).optional(),
  internalRemarks: z.string().trim().max(800).optional(),
  expectedVersion: z.number().int().positive(),
});

export type TransitionComplaintInput = z.infer<typeof transitionComplaintSchema>;

export const assignComplaintSchema = z.object({
  departmentCode: z.string().trim().min(2).max(64),
  assignedOfficerName: z.string().trim().min(2).max(120).optional(),
  priority: z.enum(COMPLAINT_PRIORITIES),
  assignmentNote: z.string().trim().max(500).optional(),
  expectedVersion: z.number().int().positive(),
});

export type AssignComplaintInput = z.infer<typeof assignComplaintSchema>;

export const recordInvestigationSchema = z.object({
  inspectionDate: z.string().trim().min(8).max(40),
  findings: z.string().trim().min(10).max(1500),
  problemVerified: z.boolean(),
  infrastructureCondition: z.enum(INFRASTRUCTURE_CONDITIONS),
  recommendedAction: z.string().trim().min(5).max(800),
  officerRemarks: z.string().trim().max(800).optional(),
  evidenceName: z.string().trim().max(180).optional(),
  evidenceMimeType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES).optional(),
  evidenceSizeBytes: z.number().int().positive().max(MAX_ATTACHMENT_SIZE_BYTES).optional(),
  expectedVersion: z.number().int().positive(),
});

export type RecordInvestigationInput = z.infer<typeof recordInvestigationSchema>;

export const recordCorrectiveActionSchema = z.object({
  actionDescription: z.string().trim().min(8).max(1200),
  startDate: z.string().trim().min(8).max(40),
  completionDate: z.string().trim().max(40).optional(),
  workStatus: z.enum(CORRECTIVE_ACTION_STATUSES),
  remarks: z.string().trim().max(800).optional(),
  expectedVersion: z.number().int().positive(),
});

export type RecordCorrectiveActionInput = z.infer<typeof recordCorrectiveActionSchema>;

export const verifyCorrectiveActionSchema = z.object({
  outcome: z.enum(['VERIFIED', 'REWORK_REQUIRED']),
  verificationNotes: z.string().trim().min(5).max(800),
  expectedVersion: z.number().int().positive(),
});

export type VerifyCorrectiveActionInput = z.infer<typeof verifyCorrectiveActionSchema>;

// --- Public DTOs (Strictly Non-PII) ---

export type CitizenPortalPersistenceMode = 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';

export interface PublicDistrictWaterDto {
  code: string;
  nameEn: string;
  nameTa: string;
  utilityNameEn: string;
  utilityNameTa: string;
  availability: WaterAvailabilityState | 'UNAVAILABLE';
  dailySupplyMld: number | null;
  targetSupplyMld: number | null;
  attainmentPct: number | null;
  storageIndexPct: number | null;
  supplyScheduleEn: string | null;
  supplyScheduleTa: string | null;
  activeZones: number | null;
  openComplaints: number;
  advisoryEn: string | null;
  advisoryTa: string | null;
  dataOrigin: DataOrigin | 'SYSTEM';
}

export interface PublicAnnouncementDto {
  id: string;
  category: AnnouncementCategory;
  severity: AnnouncementSeverity;
  districtCode: string | null;
  districtNameEn: string | null;
  districtNameTa: string | null;
  titleEn: string;
  titleTa: string;
  summaryEn: string;
  summaryTa: string;
  effectiveWindowEn: string;
  effectiveWindowTa: string;
  publishedAt: string;
  issuedByEn: string;
  issuedByTa: string;
  dataOrigin: DataOrigin;
}

export interface CitizenComplaintUpdateDto {
  id: string;
  status: ComplaintStatus;
  milestoneKey:
    | 'RECEIVED'
    | 'REVIEW_COMPLETED'
    | 'ASSIGNED_DEPT'
    | 'INVESTIGATION_STARTED'
    | 'ACTION_UNDERWAY'
    | 'RESOLUTION_SUBMITTED'
    | 'CLOSED'
    | 'REJECTED';
  noteEn: string;
  noteTa: string;
  updatedAt: string;
  actorDepartmentEn: string;
  actorDepartmentTa: string;
}

export interface CitizenComplaintDto {
  referenceNumber: string;
  category: ComplaintCategory;
  stateCode?: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  talukId?: string | null;
  localBodyId?: string | null;
  localBodyNameEn?: string | null;
  localBodyNameTa?: string | null;
  localBodyType?: LocalBodyType | null;
  urbanRural?: UrbanRuralClassification | null;
  wardId?: string | null;
  wardLabel?: string | null;
  localityId?: string | null;
  manualLocality?: string | null;
  addressLandmark?: string | null;
  location: string;
  description: string;
  status: ComplaintStatus;
  assignedDepartmentEn: string;
  assignedDepartmentTa: string;
  submittedAt: string;
  updatedAt: string;
  attachmentName: string | null;
  updates: readonly CitizenComplaintUpdateDto[];
  dataOrigin: DataOrigin;
}

export interface PublicWaterOverviewDto {
  totalDistricts: number;
  totalZones: number | null;
  totalSupplyMld: number | null;
  totalTargetMld: number | null;
  averageAttainmentPct: number | null;
  normalDistricts: number;
  limitedDistricts: number;
  alertDistricts: number;
  activeAnnouncements: number;
  openComplaints: number;
  resolvedComplaints: number;
  lastUpdatedAt: string;
  dataOrigin: DataOrigin | 'SYSTEM';
  dataAvailable: boolean;
  persistenceMode: CitizenPortalPersistenceMode;
}

export interface CitizenComplaintsSummaryDto {
  total: number;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
  byCategory: Record<ComplaintCategory, number>;
  recent: readonly Pick<
    CitizenComplaintDto,
    | 'referenceNumber'
    | 'category'
    | 'districtCode'
    | 'districtNameEn'
    | 'districtNameTa'
    | 'location'
    | 'status'
    | 'assignedDepartmentEn'
    | 'assignedDepartmentTa'
    | 'submittedAt'
    | 'dataOrigin'
  >[];
  dataOrigin: DataOrigin;
}

// --- Internal Operations DTOs (Authenticated Officials Only) ---

export interface ComplaintAssignmentDto {
  id: string;
  departmentCode: string;
  departmentNameEn: string;
  departmentNameTa: string;
  assignedOfficerName: string | null;
  priority: ComplaintPriority;
  assignmentNote: string | null;
  assignedByUserId: string;
  assignedByRole: UserRole;
  assignedAt: string;
  isReassignment: boolean;
}

export interface ComplaintInvestigationDto {
  id: string;
  inspectionDate: string;
  findings: string;
  problemVerified: boolean;
  infrastructureCondition: InfrastructureCondition;
  recommendedAction: string;
  officerRemarks: string | null;
  evidenceName: string | null;
  evidenceMimeType: string | null;
  evidenceSizeBytes: number | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  recordedAt: string;
}

export interface CorrectiveActionDto {
  id: string;
  actionDescription: string;
  startDate: string;
  completionDate: string | null;
  workStatus: CorrectiveActionStatus;
  remarks: string | null;
  recordedByUserId: string;
  recordedByRole: UserRole;
  recordedAt: string;
  verificationOutcome: VerificationOutcome;
  verificationNotes: string | null;
  verifiedByUserId: string | null;
  verifiedByRole: UserRole | null;
  verifiedAt: string | null;
}

export interface ComplaintAuditEventDto {
  id: string;
  complaintReference: string;
  actorUserId: string;
  actorRole: UserRole | 'SYSTEM' | 'CITIZEN';
  action: string;
  previousState: ComplaintStatus | null;
  newState: ComplaintStatus | null;
  reason: string | null;
  timestamp: string;
}

export interface InternalComplaintDto {
  referenceNumber: string;
  category: ComplaintCategory;
  stateCode?: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  talukId?: string | null;
  localBodyId?: string | null;
  localBodyNameEn?: string | null;
  localBodyNameTa?: string | null;
  localBodyType?: LocalBodyType | null;
  urbanRural?: UrbanRuralClassification | null;
  wardId?: string | null;
  wardLabel?: string | null;
  localityId?: string | null;
  manualLocality?: string | null;
  addressLandmark?: string | null;
  location: string;
  description: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  assignedDepartmentCode: string | null;
  assignedDepartmentEn: string;
  assignedDepartmentTa: string;
  assignedOfficerName: string | null;
  dueAt: string;
  isOverdue: boolean;
  submittedAt: string;
  updatedAt: string;
  attachmentName: string | null;
  rowVersion: number;
  dataOrigin: DataOrigin;
  hasRecordedInspection: boolean;
  hasVerifiedCorrectiveAction: boolean;
  publicUpdates: readonly CitizenComplaintUpdateDto[];
  assignments: readonly ComplaintAssignmentDto[];
  investigations: readonly ComplaintInvestigationDto[];
  correctiveActions: readonly CorrectiveActionDto[];
  auditTrail: readonly ComplaintAuditEventDto[];
}

export interface ComplaintOpsMetricsDto {
  total: number;
  newCount: number;
  underReviewCount: number;
  assignedCount: number;
  inInvestigationCount: number;
  resolvedCount: number;
  overdueCount: number;
}

export interface ComplaintOpsListDto {
  metrics: ComplaintOpsMetricsDto;
  items: readonly InternalComplaintDto[];
  dataOrigin: DataOrigin;
}

export function formatComplaintReference(year: number, sequence: number): string {
  return `NG-TN-${year}-${String(sequence).padStart(4, '0')}`;
}

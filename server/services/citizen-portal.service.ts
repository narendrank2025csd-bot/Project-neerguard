import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_DEPARTMENTS,
  isComplaintTerminal,
  isComplaintTransitionAllowed,
  isReasonRequiredForStatus,
  type AnnouncementCategory,
  type AssignComplaintInput,
  type CitizenComplaintDto,
  type CitizenComplaintsSummaryDto,
  type CitizenComplaintUpdateDto,
  type ComplaintAssignmentDto,
  type ComplaintAuditEventDto,
  type ComplaintCategory,
  type ComplaintDepartmentOptionDto,
  type ComplaintInvestigationDto,
  type ComplaintOpsFilterQuery,
  type ComplaintOpsListDto,
  type ComplaintOpsMetricsDto,
  type ComplaintPriority,
  type ComplaintStatus,
  type CorrectiveActionDto,
  type CreateCitizenComplaintInput,
  type InternalComplaintDto,
  type PublicAnnouncementDto,
  type PublicDistrictWaterDto,
  type PublicWaterOverviewDto,
  type RecordCorrectiveActionInput,
  type RecordInvestigationInput,
  type TransitionComplaintInput,
  type VerifyCorrectiveActionInput,
  type WaterAvailabilityState,
} from '../../shared/citizen-portal.ts';
import type { UserRole } from '../../shared/enums.ts';
import type { AccessScope } from '../../shared/permissions.ts';
import {
  createInMemoryComplaintRepository,
  type ComplaintRepository,
  type StoredComplaintRecord,
} from '../db/repositories/complaints.repository.ts';
import { SEED_DISTRICTS } from '../db/seed/districts.ts';
import { AppError } from '../middleware/error-handler.ts';
import {
  findLocalBodyById,
  validateLocationHierarchy,
} from '../../shared/tn-admin-directory.ts';

interface DistrictCatalogEntry {
  code: string;
  districtId: string;
  nameEn: string;
  nameTa: string;
  utilityNameEn: string;
  utilityNameTa: string;
  availability: WaterAvailabilityState;
  dailySupplyMld: number;
  targetSupplyMld: number;
  storageIndexPct: number;
  supplyScheduleEn: string;
  supplyScheduleTa: string;
  activeZones: number;
  advisoryEn: string | null;
  advisoryTa: string | null;
}

export interface ComplaintActor {
  userId: string;
  role: UserRole;
  fullName?: string;
}

function getSeedDistrictId(code: string): string {
  return SEED_DISTRICTS.find((d) => d.code === code)?.id ?? code;
}

function resolveSeedDistrictIdOrNull(code: string): string | null {
  return SEED_DISTRICTS.find((d) => d.code === code)?.id ?? null;
}

/**
 * Deterministic demonstration dataset aligned with PROJECT NEERGUARD seed districts
 * (`TN-CHE`, `TN-CBE`, `TN-MDU`, `TN-TRY`). Always tagged `SYNTHETIC_DEMO` so UI
 * clearly distinguishes demonstration records from live verified telemetry.
 */
const DISTRICT_CATALOG: readonly DistrictCatalogEntry[] = [
  {
    code: 'TN-CHE',
    districtId: getSeedDistrictId('TN-CHE'),
    nameEn: 'Chennai',
    nameTa: 'சென்னை',
    utilityNameEn: 'CMWSSB (Chennai Metro Water)',
    utilityNameTa: 'சென்னைப் பெருநகர் குடிநீர் வழங்கல் வாரியம்',
    availability: 'NORMAL',
    dailySupplyMld: 985,
    targetSupplyMld: 1050,
    storageIndexPct: 74,
    supplyScheduleEn: 'Daily 05:30 – 09:00 and 17:30 – 19:30 IST',
    supplyScheduleTa: 'தினசரி காலை 05:30 – 09:00 மற்றும் மாலை 17:30 – 19:30',
    activeZones: 15,
    advisoryEn: 'Scheduled valve balancing in Royapuram North depot on Sunday morning.',
    advisoryTa: 'ஞாயிற்றுக்கிழமை காலை ராயபுரம் வடக்கு பகுதியில் வால்வு சமநிலை பணி.',
  },
  {
    code: 'TN-CBE',
    districtId: getSeedDistrictId('TN-CBE'),
    nameEn: 'Coimbatore',
    nameTa: 'கோயம்புத்தூர்',
    utilityNameEn: 'CCMC Water Supply & TWAD',
    utilityNameTa: 'கோவை மாநகராட்சி மற்றும் குடிநீர் வடிகால் வாரியம்',
    availability: 'LIMITED',
    dailySupplyMld: 248,
    targetSupplyMld: 295,
    storageIndexPct: 58,
    supplyScheduleEn: 'Alternate days 06:00 – 09:30 IST',
    supplyScheduleTa: 'ஒரு நாள் விட்டு ஒரு நாள் காலை 06:00 – 09:30',
    activeZones: 10,
    advisoryEn: 'Feeder line pressure adjustment active across western wards.',
    advisoryTa: 'மேற்கு வார்டுகளில் குழாய் அழுத்த சீரமைப்பு நடைமுறையில் உள்ளது.',
  },
  {
    code: 'TN-MDU',
    districtId: getSeedDistrictId('TN-MDU'),
    nameEn: 'Madurai',
    nameTa: 'மதுரை',
    utilityNameEn: 'MCMC Water Works & TWAD',
    utilityNameTa: 'மதுரை மாநகராட்சி மற்றும் குடிநீர் வடிகால் வாரியம்',
    availability: 'NORMAL',
    dailySupplyMld: 196,
    targetSupplyMld: 215,
    storageIndexPct: 68,
    supplyScheduleEn: 'Daily 06:00 – 08:45 IST (sector rotation)',
    supplyScheduleTa: 'தினசரி காலை 06:00 – 08:45 (பிரிவு சுழற்சி)',
    activeZones: 8,
    advisoryEn: null,
    advisoryTa: null,
  },
  {
    code: 'TN-TRY',
    districtId: getSeedDistrictId('TN-TRY'),
    nameEn: 'Tiruchirappalli',
    nameTa: 'திருச்சிராப்பள்ளி',
    utilityNameEn: 'TCMC Water Works & TWAD',
    utilityNameTa: 'திருச்சி மாநகராட்சி மற்றும் குடிநீர் வடிகால் வாரியம்',
    availability: 'ALERT',
    dailySupplyMld: 112,
    targetSupplyMld: 148,
    storageIndexPct: 41,
    supplyScheduleEn: 'Alternate days 05:30 – 08:00 IST (tanker support in Ward 04)',
    supplyScheduleTa: 'ஒரு நாள் விட்டு ஒரு நாள் 05:30 – 08:00 (வார்டு 04 டேங்கர் உதவி)',
    activeZones: 6,
    advisoryEn: 'Temporary low pressure reported near Srirangam overhead tank inlet.',
    advisoryTa: 'ஸ்ரீரங்கம் மேல்நிலைத் தொட்டி பகுதியில் தற்காலிக குறைந்த அழுத்தம்.',
  },
];

const ANNOUNCEMENTS_SEED: readonly PublicAnnouncementDto[] = [
  {
    id: 'ann-001',
    category: 'SUPPLY_INTERRUPTION',
    severity: 'URGENT',
    districtCode: 'TN-TRY',
    districtNameEn: 'Tiruchirappalli',
    districtNameTa: 'திருச்சிராப்பள்ளி',
    titleEn: 'Temporary supply reduction in Srirangam Ward 04',
    titleTa: 'ஸ்ரீரங்கம் வார்டு 04-ல் தற்காலிக குடிநீர் விநியோகக் குறைப்பு',
    summaryEn:
      'Pressure testing along the main feeder line will reduce morning supply duration for 24 hours. Mobile water tankers are stationed at three community points.',
    summaryTa:
      'பிரதான குழாய் அழுத்த சோதனையால் 24 மணி நேரத்திற்கு காலை விநியோக நேரம் குறைக்கப்படும். மூன்று மையங்களில் நடமாடும் குடிநீர் டேங்கர்கள் நிறுத்தப்பட்டுள்ளன.',
    effectiveWindowEn: '22 Dec 2026, 05:00 – 23 Dec 2026, 05:00 IST',
    effectiveWindowTa: '22 டிச 2026, 05:00 – 23 டிச 2026, 05:00',
    publishedAt: '2026-12-21T08:00:00Z',
    issuedByEn: 'Tiruchirappalli City Municipal Corporation',
    issuedByTa: 'திருச்சிராப்பள்ளி மாநகராட்சி',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
  {
    id: 'ann-002',
    category: 'MAINTENANCE',
    severity: 'ADVISORY',
    districtCode: 'TN-CHE',
    districtNameEn: 'Chennai',
    districtNameTa: 'சென்னை',
    titleEn: 'Planned valve balancing in Royapuram North depot',
    titleTa: 'ராயபுரம் வடக்கு பகுதியில் திட்டமிட்ட வால்வு சமநிலை பணி',
    summaryEn:
      'Routine maintenance on pressure-reducing valves may cause mild fluctuation between 10:00 and 14:00 IST. Morning and evening supply schedules remain unchanged.',
    summaryTa:
      'அழுத்தக் கட்டுப்பாட்டு வால்வுகளில் வழக்கமான பராமரிப்பால் 10:00 முதல் 14:00 வரை சிறிய ஏற்ற இறக்கம் இருக்கலாம். காலை, மாலை விநியோக நேரம் மாறாது.',
    effectiveWindowEn: '24 Dec 2026, 10:00 – 14:00 IST',
    effectiveWindowTa: '24 டிச 2026, 10:00 – 14:00',
    publishedAt: '2026-12-20T11:30:00Z',
    issuedByEn: 'CMWSSB Operations Desk',
    issuedByTa: 'சென்னைப் பெருநகர் குடிநீர் வழங்கல் வாரியம்',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
  {
    id: 'ann-003',
    category: 'CONSERVATION',
    severity: 'INFO',
    districtCode: null,
    districtNameEn: null,
    districtNameTa: null,
    titleEn: 'Statewide rainwater harvesting inspection advisory',
    titleTa: 'மாநில அளவிலான மழைநீர் சேகரிப்பு ஆய்வு அறிவிப்பு',
    summaryEn:
      'Households and civic buildings are encouraged to clear rooftop filters and recharge wells ahead of late-season showers to sustain groundwater reserves.',
    summaryTa:
      'நிலத்தடி நீரைப் பாதுகாக்க வீடுகள் மற்றும் பொதுக் கட்டிடங்கள் கூரை வடிகட்டிகள் மற்றும் மழைநீர் சேகரிப்பு தொட்டிகளைத் தூய்மைப்படுத்த அறிவுறுத்தப்படுகிறது.',
    effectiveWindowEn: 'Ongoing public advisory',
    effectiveWindowTa: 'தொடர் பொது அறிவிப்பு',
    publishedAt: '2026-12-18T06:00:00Z',
    issuedByEn: 'Tamil Nadu Water Resources Department',
    issuedByTa: 'தமிழ்நாடு நீர்வளத் துறை',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
  {
    id: 'ann-004',
    category: 'EMERGENCY',
    severity: 'URGENT',
    districtCode: 'TN-CBE',
    districtNameEn: 'Coimbatore',
    districtNameTa: 'கோயம்புத்தூர்',
    titleEn: 'Feeder pipe repair near RS Puram junction',
    titleTa: 'ஆர்.எஸ்.புரம் சந்திப்பில் பிரதான குழாய் பழுதுபார்ப்பு',
    summaryEn:
      'Field engineers are isolating a suspected joint leak. Residents noticing discoloured water after restoration are advised to flush taps for five minutes and report via this portal.',
    summaryTa:
      'களப் பொறியாளர்கள் சந்தேகத்திற்கிடமான குழாய் கசிவை சரிசெய்து வருகின்றனர். விநியோகம் மீட்கப்பட்ட பின் நிற மாற்றம் தெரிந்தால் 5 நிமிடம் நீர் விட்டுப் பயன்படுத்தவும்.',
    effectiveWindowEn: '21 Dec 2026, 13:00 – 22:00 IST',
    effectiveWindowTa: '21 டிச 2026, 13:00 – 22:00',
    publishedAt: '2026-12-21T07:15:00Z',
    issuedByEn: 'Coimbatore City Municipal Corporation',
    issuedByTa: 'கோயம்புத்தூர் மாநகராட்சி',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
];

function computeDefaultDueAt(submittedAtIso: string, category: ComplaintCategory): string {
  const baseMs = new Date(submittedAtIso).getTime();
  const hours =
    category === 'WATER_CONTAMINATION' || category === 'PIPE_DAMAGE'
      ? 24
      : category === 'WATER_LEAKAGE' || category === 'OVERFLOWING_TANK'
        ? 48
        : 72;
  return new Date(baseMs + hours * 60 * 60 * 1000).toISOString();
}

function defaultPriorityForCategory(category: ComplaintCategory): ComplaintPriority {
  if (category === 'WATER_CONTAMINATION') return 'CRITICAL';
  if (category === 'PIPE_DAMAGE' || category === 'WATER_LEAKAGE') return 'HIGH';
  if (category === 'OVERFLOWING_TANK' || category === 'LOW_PRESSURE') return 'MEDIUM';
  return 'LOW';
}

function milestoneForStatus(
  status: ComplaintStatus,
): CitizenComplaintUpdateDto['milestoneKey'] {
  switch (status) {
    case 'SUBMITTED':
      return 'RECEIVED';
    case 'UNDER_REVIEW':
    case 'ACCEPTED':
      return 'REVIEW_COMPLETED';
    case 'ASSIGNED':
      return 'ASSIGNED_DEPT';
    case 'INVESTIGATION_IN_PROGRESS':
      return 'INVESTIGATION_STARTED';
    case 'ACTION_REQUIRED':
      return 'ACTION_UNDERWAY';
    case 'RESOLVED':
      return 'RESOLUTION_SUBMITTED';
    case 'CLOSED':
      return 'CLOSED';
    case 'REJECTED':
      return 'REJECTED';
  }
}

function defaultPublicNoteForStatus(
  status: ComplaintStatus,
  departmentEn: string,
  departmentTa: string,
): { noteEn: string; noteTa: string } {
  switch (status) {
    case 'SUBMITTED':
      return {
        noteEn: 'Complaint received and registered for departmental review.',
        noteTa: 'புகார் பெறப்பட்டு துறை ஆய்வுக்குப் பதிவு செய்யப்பட்டுள்ளது.',
      };
    case 'UNDER_REVIEW':
      return {
        noteEn: 'Complaint is currently under review by the municipal intake team.',
        noteTa: 'புகார் மாநகராட்சி ஆய்வுக் குழுவின் பரிசீலனையில் உள்ளது.',
      };
    case 'ACCEPTED':
      return {
        noteEn: 'Review completed. Complaint accepted for operational assignment.',
        noteTa: 'ஆய்வு நிறைவடைந்தது. பணி ஒதுக்கீட்டிற்காக புகார் ஏற்கப்பட்டது.',
      };
    case 'ASSIGNED':
      return {
        noteEn: `Assigned to ${departmentEn} for field assessment.`,
        noteTa: `கள மதிப்பீட்டிற்காக ${departmentTa} பிரிவுக்கு ஒதுக்கப்பட்டது.`,
      };
    case 'INVESTIGATION_IN_PROGRESS':
      return {
        noteEn: `Field investigation started by ${departmentEn}.`,
        noteTa: `${departmentTa} பிரிவால் கள ஆய்வு தொடங்கப்பட்டுள்ளது.`,
      };
    case 'ACTION_REQUIRED':
      return {
        noteEn: 'Corrective maintenance action underway.',
        noteTa: 'சீரமைப்புப் பணி நடைபெற்று வருகிறது.',
      };
    case 'RESOLVED':
      return {
        noteEn: 'Resolution submitted after verified corrective work.',
        noteTa: 'சரிபார்க்கப்பட்ட சீரமைப்புப் பணிக்குப் பின் தீர்வு சமர்ப்பிக்கப்பட்டது.',
      };
    case 'CLOSED':
      return {
        noteEn: 'Complaint closed following administrative confirmation.',
        noteTa: 'நிர்வாக உறுதிப்படுத்தலைத் தொடர்ந்து புகார் மூடப்பட்டது.',
      };
    case 'REJECTED':
      return {
        noteEn: 'Complaint could not be processed after review.',
        noteTa: 'ஆய்வைத் தொடர்ந்து இந்தப் புகாரைச் செயல்படுத்த முடியவில்லை.',
      };
  }
}

function createSeedComplaints(): StoredComplaintRecord[] {
  return [
    {
      id: 'seed-complaint-1001',
      referenceNumber: 'NG-TN-2026-1001',
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-CHE',
      districtId: getSeedDistrictId('TN-CHE'),
      districtNameEn: 'Chennai',
      districtNameTa: 'சென்னை',
      location: 'MS Koil Street, Royapuram North',
      description: 'Persistent clean-water seepage near the corner junction valve since morning.',
      status: 'INVESTIGATION_IN_PROGRESS',
      priority: 'HIGH',
      assignedDepartmentCode: 'CMWSSB_ZONE_5',
      assignedDepartmentEn: 'CMWSSB Zone V Maintenance',
      assignedDepartmentTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
      assignedOfficerName: 'K. Murugan (Zone Inspector)',
      dueAt: '2026-12-23T06:40:00Z',
      submittedAt: '2026-12-19T06:40:00Z',
      updatedAt: '2026-12-21T04:15:00Z',
      attachmentName: 'royapuram_valve.jpg',
      rowVersion: 4,
      dataOrigin: 'SYNTHETIC_DEMO',
      publicUpdates: [
        {
          id: 'upd-1001-1',
          status: 'SUBMITTED',
          milestoneKey: 'RECEIVED',
          noteEn: 'Complaint received and registered with reference NG-TN-2026-1001.',
          noteTa: 'புகார் பெறப்பட்டு NG-TN-2026-1001 குறிப்பு எண்ணுடன் பதிவு செய்யப்பட்டது.',
          updatedAt: '2026-12-19T06:40:00Z',
          actorDepartmentEn: 'NEERGUARD Citizen Desk',
          actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
        },
        {
          id: 'upd-1001-2',
          status: 'ACCEPTED',
          milestoneKey: 'REVIEW_COMPLETED',
          noteEn: 'Review completed. Complaint accepted for operational assignment.',
          noteTa: 'ஆய்வு நிறைவடைந்தது. பணி ஒதுக்கீட்டிற்காக புகார் ஏற்கப்பட்டது.',
          updatedAt: '2026-12-19T09:05:00Z',
          actorDepartmentEn: 'CMWSSB Intake Desk',
          actorDepartmentTa: 'சென்னைக் குடிநீர் வரவேற்புப் பிரிவு',
        },
        {
          id: 'upd-1001-3',
          status: 'ASSIGNED',
          milestoneKey: 'ASSIGNED_DEPT',
          noteEn: 'Assigned to CMWSSB Zone V Maintenance for valve inspection.',
          noteTa: 'வால்வு ஆய்விற்காக மண்டலம் V பராமரிப்புக் குழுவிற்கு ஒதுக்கப்பட்டது.',
          updatedAt: '2026-12-19T11:20:00Z',
          actorDepartmentEn: 'CMWSSB Zone V Maintenance',
          actorDepartmentTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
        },
        {
          id: 'upd-1001-4',
          status: 'INVESTIGATION_IN_PROGRESS',
          milestoneKey: 'INVESTIGATION_STARTED',
          noteEn: 'Field investigation started; junction valve gasket leak confirmed.',
          noteTa: 'கள ஆய்வு தொடங்கப்பட்டது; சந்திப்பு வால்வு கேஸ்கெட் கசிவு கண்டறியப்பட்டது.',
          updatedAt: '2026-12-21T04:15:00Z',
          actorDepartmentEn: 'CMWSSB Zone V Maintenance',
          actorDepartmentTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
        },
      ],
      assignments: [
        {
          id: 'asg-1001-1',
          departmentCode: 'CMWSSB_ZONE_5',
          departmentNameEn: 'CMWSSB Zone V Maintenance',
          departmentNameTa: 'சென்னைப் பெருநகர் குடிநீர் மண்டலம் V பராமரிப்பு',
          assignedOfficerName: 'K. Murugan (Zone Inspector)',
          priority: 'HIGH',
          assignmentNote: 'Check 200mm sluice valve gland packing during evening cycle.',
          assignedByUserId: 'seed-engineer-che',
          assignedByRole: 'ENGINEER',
          assignedAt: '2026-12-19T11:20:00Z',
          isReassignment: false,
        },
      ],
      investigations: [
        {
          id: 'inv-1001-1',
          inspectionDate: '2026-12-20T09:30:00Z',
          findings: 'Confirmed clean-water seepage from worn rubber flange gasket on 200mm junction valve.',
          problemVerified: true,
          infrastructureCondition: 'POOR',
          recommendedAction: 'Replace flange gasket and pressure-test adjacent tee joint.',
          officerRemarks: 'Traffic cones placed safely around inspection pit.',
          evidenceName: 'valve_gasket_inspection.jpg',
          evidenceMimeType: 'image/jpeg',
          evidenceSizeBytes: 318400,
          recordedByUserId: 'seed-field-officer-che',
          recordedByRole: 'FIELD_OFFICER',
          recordedAt: '2026-12-20T10:05:00Z',
        },
      ],
      correctiveActions: [
        {
          id: 'act-1001-1',
          actionDescription: 'Isolate Depot 55 branch line and replace 200mm flange gasket assembly.',
          startDate: '2026-12-21T03:30:00Z',
          completionDate: null,
          workStatus: 'IN_PROGRESS',
          remarks: 'Spare gasket issued from Royapuram store; awaiting pressure check.',
          recordedByUserId: 'seed-field-officer-che',
          recordedByRole: 'FIELD_OFFICER',
          recordedAt: '2026-12-21T04:15:00Z',
          verificationOutcome: 'PENDING',
          verificationNotes: null,
          verifiedByUserId: null,
          verifiedByRole: null,
          verifiedAt: null,
        },
      ],
      auditTrail: [
        {
          id: 'aud-1001-1',
          complaintReference: 'NG-TN-2026-1001',
          actorUserId: 'citizen-public',
          actorRole: 'CITIZEN',
          action: 'COMPLAINT_SUBMITTED',
          previousState: null,
          newState: 'SUBMITTED',
          reason: null,
          timestamp: '2026-12-19T06:40:00Z',
        },
        {
          id: 'aud-1001-2',
          complaintReference: 'NG-TN-2026-1001',
          actorUserId: 'seed-engineer-che',
          actorRole: 'ENGINEER',
          action: 'COMPLAINT_ASSIGNED',
          previousState: 'ACCEPTED',
          newState: 'ASSIGNED',
          reason: 'Assigned to CMWSSB Zone V Maintenance',
          timestamp: '2026-12-19T11:20:00Z',
        },
        {
          id: 'aud-1001-3',
          complaintReference: 'NG-TN-2026-1001',
          actorUserId: 'seed-field-officer-che',
          actorRole: 'FIELD_OFFICER',
          action: 'INVESTIGATION_RECORDED',
          previousState: 'INVESTIGATION_IN_PROGRESS',
          newState: 'INVESTIGATION_IN_PROGRESS',
          reason: 'Verified gasket seepage',
          timestamp: '2026-12-20T10:05:00Z',
        },
      ],
    },
    {
      id: 'seed-complaint-1002',
      referenceNumber: 'NG-TN-2026-1002',
      category: 'LOW_PRESSURE',
      districtCode: 'TN-TRY',
      districtId: getSeedDistrictId('TN-TRY'),
      districtNameEn: 'Tiruchirappalli',
      districtNameTa: 'திருச்சிராப்பள்ளி',
      location: 'West Chithirai Street, Srirangam',
      description: 'Water pressure drops noticeably after 07:00 IST on supply days.',
      status: 'ASSIGNED',
      priority: 'MEDIUM',
      assignedDepartmentCode: 'TCMC_DISTRIBUTION',
      assignedDepartmentEn: 'TCMC Distribution Division',
      assignedDepartmentTa: 'திருச்சி மாநகராட்சி விநியோகப் பிரிவு',
      assignedOfficerName: 'S. Anbazhagan',
      // Intentionally in the past relative to 2026-12-21 so overdue metric is genuinely derived
      dueAt: '2026-12-20T09:10:00Z',
      submittedAt: '2026-12-17T09:10:00Z',
      updatedAt: '2026-12-19T05:00:00Z',
      attachmentName: null,
      rowVersion: 2,
      dataOrigin: 'SYNTHETIC_DEMO',
      publicUpdates: [
        {
          id: 'upd-1002-1',
          status: 'SUBMITTED',
          milestoneKey: 'RECEIVED',
          noteEn: 'Complaint received for pressure assessment.',
          noteTa: 'அழுத்த மதிப்பீட்டிற்காக புகார் பதிவு செய்யப்பட்டது.',
          updatedAt: '2026-12-17T09:10:00Z',
          actorDepartmentEn: 'NEERGUARD Citizen Desk',
          actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
        },
        {
          id: 'upd-1002-2',
          status: 'ASSIGNED',
          milestoneKey: 'ASSIGNED_DEPT',
          noteEn: 'Assigned to TCMC Distribution Division for pressure gauge inspection.',
          noteTa: 'அழுத்த பரிசோதனைக்காக திருச்சி மாநகராட்சி விநியோகப் பிரிவுக்கு ஒதுக்கப்பட்டது.',
          updatedAt: '2026-12-19T05:00:00Z',
          actorDepartmentEn: 'TCMC Distribution Division',
          actorDepartmentTa: 'திருச்சி மாநகராட்சி விநியோகப் பிரிவு',
        },
      ],
      assignments: [
        {
          id: 'asg-1002-1',
          departmentCode: 'TCMC_DISTRIBUTION',
          departmentNameEn: 'TCMC Distribution Division',
          departmentNameTa: 'திருச்சி மாநகராட்சி விநியோகப் பிரிவு',
          assignedOfficerName: 'S. Anbazhagan',
          priority: 'MEDIUM',
          assignmentNote: 'Measure end-of-line pressure during morning supply slot.',
          assignedByUserId: 'seed-engineer-try',
          assignedByRole: 'ENGINEER',
          assignedAt: '2026-12-19T05:00:00Z',
          isReassignment: false,
        },
      ],
      investigations: [],
      correctiveActions: [],
      auditTrail: [
        {
          id: 'aud-1002-1',
          complaintReference: 'NG-TN-2026-1002',
          actorUserId: 'citizen-public',
          actorRole: 'CITIZEN',
          action: 'COMPLAINT_SUBMITTED',
          previousState: null,
          newState: 'SUBMITTED',
          reason: null,
          timestamp: '2026-12-17T09:10:00Z',
        },
        {
          id: 'aud-1002-2',
          complaintReference: 'NG-TN-2026-1002',
          actorUserId: 'seed-engineer-try',
          actorRole: 'ENGINEER',
          action: 'COMPLAINT_ASSIGNED',
          previousState: 'ACCEPTED',
          newState: 'ASSIGNED',
          reason: 'Scheduled morning gauge verification',
          timestamp: '2026-12-19T05:00:00Z',
        },
      ],
    },
    {
      id: 'seed-complaint-1003',
      referenceNumber: 'NG-TN-2026-1003',
      category: 'OVERFLOWING_TANK',
      districtCode: 'TN-MDU',
      districtId: getSeedDistrictId('TN-MDU'),
      districtNameEn: 'Madurai',
      districtNameTa: 'மதுரை',
      location: 'KK Nagar Main Road, near Community Hall',
      description: 'Overhead tank overflowed briefly during late-night pumping cycle.',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      assignedDepartmentCode: 'MCMC_TANK_OPS',
      assignedDepartmentEn: 'MCMC Overhead Tank Operations',
      assignedDepartmentTa: 'மதுரை மாநகராட்சி மேல்நிலைத் தொட்டி பிரிவு',
      assignedOfficerName: 'R. Kavitha',
      dueAt: '2026-12-18T03:50:00Z',
      submittedAt: '2026-12-16T03:50:00Z',
      updatedAt: '2026-12-17T10:30:00Z',
      attachmentName: null,
      rowVersion: 5,
      dataOrigin: 'SYNTHETIC_DEMO',
      publicUpdates: [
        {
          id: 'upd-1003-1',
          status: 'SUBMITTED',
          milestoneKey: 'RECEIVED',
          noteEn: 'Reported overnight overflow registered.',
          noteTa: 'இரவு நேர நீர் வழிந்தோடல் புகார் பதிவு செய்யப்பட்டது.',
          updatedAt: '2026-12-16T03:50:00Z',
          actorDepartmentEn: 'NEERGUARD Citizen Desk',
          actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
        },
        {
          id: 'upd-1003-2',
          status: 'RESOLVED',
          milestoneKey: 'RESOLUTION_SUBMITTED',
          noteEn: 'Float level cutoff recalibrated and verified during subsequent pumping cycle.',
          noteTa: 'தானியங்கி அளவு நிறுத்தி சீரமைக்கப்பட்டு அடுத்த சுழற்சியில் சரிபார்க்கப்பட்டது.',
          updatedAt: '2026-12-17T10:30:00Z',
          actorDepartmentEn: 'MCMC Overhead Tank Operations',
          actorDepartmentTa: 'மதுரை மாநகராட்சி மேல்நிலைத் தொட்டி பிரிவு',
        },
      ],
      assignments: [
        {
          id: 'asg-1003-1',
          departmentCode: 'MCMC_TANK_OPS',
          departmentNameEn: 'MCMC Overhead Tank Operations',
          departmentNameTa: 'மதுரை மாநகராட்சி மேல்நிலைத் தொட்டி பிரிவு',
          assignedOfficerName: 'R. Kavitha',
          priority: 'MEDIUM',
          assignmentNote: 'Inspect automatic float cutoff switch.',
          assignedByUserId: 'seed-engineer-mdu',
          assignedByRole: 'ENGINEER',
          assignedAt: '2026-12-16T06:00:00Z',
          isReassignment: false,
        },
      ],
      investigations: [
        {
          id: 'inv-1003-1',
          inspectionDate: '2026-12-16T08:00:00Z',
          findings: 'Float sensor arm drifted out of calibration causing 15-minute overflow.',
          problemVerified: true,
          infrastructureCondition: 'FAIR',
          recommendedAction: 'Recalibrate float switch and test automated shutoff.',
          officerRemarks: 'Pump house wiring verified intact.',
          evidenceName: null,
          evidenceMimeType: null,
          evidenceSizeBytes: null,
          recordedByUserId: 'seed-field-officer-mdu',
          recordedByRole: 'FIELD_OFFICER',
          recordedAt: '2026-12-16T08:45:00Z',
        },
      ],
      correctiveActions: [
        {
          id: 'act-1003-1',
          actionDescription: 'Recalibrated high-level float cutoff and verified shutoff across full cycle.',
          startDate: '2026-12-16T10:00:00Z',
          completionDate: '2026-12-16T14:00:00Z',
          workStatus: 'COMPLETED',
          remarks: 'No overflow observed during night pumping cycle.',
          recordedByUserId: 'seed-field-officer-mdu',
          recordedByRole: 'FIELD_OFFICER',
          recordedAt: '2026-12-16T14:15:00Z',
          verificationOutcome: 'VERIFIED',
          verificationNotes: 'Verified via automated cycle check and tank operator sign-off.',
          verifiedByUserId: 'seed-engineer-mdu',
          verifiedByRole: 'ENGINEER',
          verifiedAt: '2026-12-17T10:15:00Z',
        },
      ],
      auditTrail: [
        {
          id: 'aud-1003-1',
          complaintReference: 'NG-TN-2026-1003',
          actorUserId: 'citizen-public',
          actorRole: 'CITIZEN',
          action: 'COMPLAINT_SUBMITTED',
          previousState: null,
          newState: 'SUBMITTED',
          reason: null,
          timestamp: '2026-12-16T03:50:00Z',
        },
        {
          id: 'aud-1003-2',
          complaintReference: 'NG-TN-2026-1003',
          actorUserId: 'seed-engineer-mdu',
          actorRole: 'ENGINEER',
          action: 'STATUS_CHANGED',
          previousState: 'ACTION_REQUIRED',
          newState: 'RESOLVED',
          reason: 'Verified float cutoff calibration',
          timestamp: '2026-12-17T10:30:00Z',
        },
      ],
    },
    {
      id: 'seed-complaint-1004',
      referenceNumber: 'NG-TN-2026-1004',
      category: 'PIPE_DAMAGE',
      districtCode: 'TN-CBE',
      districtId: getSeedDistrictId('TN-CBE'),
      districtNameEn: 'Coimbatore',
      districtNameTa: 'கோயம்புத்தூர்',
      location: 'DB Road, RS Puram East',
      description: 'Minor road excavation exposed feeder pipe coupling with active dripping.',
      status: 'SUBMITTED',
      priority: 'HIGH',
      assignedDepartmentCode: null,
      assignedDepartmentEn: 'CCMC Water Supply & TWAD — Intake Desk',
      assignedDepartmentTa: 'கோவை மாநகராட்சி மற்றும் குடிநீர் வடிகால் வாரியம் — வரவேற்புப் பிரிவு',
      assignedOfficerName: null,
      dueAt: '2026-12-22T08:00:00Z',
      submittedAt: '2026-12-21T06:00:00Z',
      updatedAt: '2026-12-21T06:00:00Z',
      attachmentName: 'rs_puram_coupling.webp',
      rowVersion: 1,
      dataOrigin: 'SYNTHETIC_DEMO',
      publicUpdates: [
        {
          id: 'upd-1004-1',
          status: 'SUBMITTED',
          milestoneKey: 'RECEIVED',
          noteEn: 'Complaint received and queued for municipal review.',
          noteTa: 'புகார் பெறப்பட்டு மாநகராட்சி ஆய்வுக்கு அனுப்பப்பட்டுள்ளது.',
          updatedAt: '2026-12-21T06:00:00Z',
          actorDepartmentEn: 'NEERGUARD Citizen Desk',
          actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
        },
      ],
      assignments: [],
      investigations: [],
      correctiveActions: [],
      auditTrail: [
        {
          id: 'aud-1004-1',
          complaintReference: 'NG-TN-2026-1004',
          actorUserId: 'citizen-public',
          actorRole: 'CITIZEN',
          action: 'COMPLAINT_SUBMITTED',
          previousState: null,
          newState: 'SUBMITTED',
          reason: null,
          timestamp: '2026-12-21T06:00:00Z',
        },
      ],
    },
  ];
}

export class CitizenPortalService {
  private readonly repository: ComplaintRepository;

  constructor(repository?: ComplaintRepository) {
    this.repository = repository ?? createInMemoryComplaintRepository(createSeedComplaints());
  }

  getPersistenceMode(): 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED' {
    return this.repository.mode;
  }

  getPublicDataOrigin(): 'SYNTHETIC_DEMO' | 'MANUAL_ENTRY' | 'SYSTEM' {
    if (this.repository.mode === 'IN_MEMORY_DEMO') return 'SYNTHETIC_DEMO';
    if (this.repository.mode === 'POSTGRES') return 'MANUAL_ENTRY';
    return 'SYSTEM';
  }

  private isDemoMode(): boolean {
    return this.repository.mode === 'IN_MEMORY_DEMO';
  }

  private getDefaultDataOrigin(): 'MANUAL_ENTRY' | 'SYNTHETIC_DEMO' {
    return this.repository.mode === 'POSTGRES' ? 'MANUAL_ENTRY' : 'SYNTHETIC_DEMO';
  }

  private canScopeAccessDistrict(scope: AccessScope, record: StoredComplaintRecord): boolean {
    if (scope.hasStatewideRead) {
      return true;
    }
    return (
      (record.districtId !== null && scope.districtIds.includes(record.districtId)) ||
      scope.districtIds.includes(record.districtCode)
    );
  }

  private isOverdue(record: StoredComplaintRecord, nowMs = Date.now()): boolean {
    if (record.status === 'RESOLVED' || isComplaintTerminal(record.status)) {
      return false;
    }
    const dueMs = new Date(record.dueAt).getTime();
    return Number.isFinite(dueMs) && dueMs < nowMs;
  }

  private toPublicDto(record: StoredComplaintRecord): CitizenComplaintDto {
    const localBody = record.localBodyId ? findLocalBodyById(record.localBodyId) : null;
    return {
      referenceNumber: record.referenceNumber,
      category: record.category,
      stateCode: record.stateCode ?? 'TN',
      districtCode: record.districtCode,
      districtNameEn: record.districtNameEn,
      districtNameTa: record.districtNameTa,
      talukId: record.subdivisionId ?? null,
      localBodyId: record.localBodyId ?? null,
      localBodyNameEn: localBody?.nameEn ?? null,
      localBodyNameTa: localBody?.nameTa ?? null,
      localBodyType: record.localBodyType ?? null,
      urbanRural: record.urbanRural ?? null,
      wardId: record.wardId ?? null,
      wardLabel: record.wardLabel ?? null,
      localityId: record.localityId ?? null,
      manualLocality: record.manualLocality ?? null,
      addressLandmark: record.addressLandmark ?? null,
      location: record.location,
      description: record.description,
      status: record.status,
      assignedDepartmentEn: record.assignedDepartmentEn,
      assignedDepartmentTa: record.assignedDepartmentTa,
      submittedAt: record.submittedAt,
      updatedAt: record.updatedAt,
      attachmentName: record.attachmentName,
      // Explicitly copy only sanitized public update entries (zero internal remarks / PII)
      updates: record.publicUpdates.map((u) => ({
        id: u.id,
        status: u.status,
        milestoneKey: u.milestoneKey,
        noteEn: u.noteEn,
        noteTa: u.noteTa,
        updatedAt: u.updatedAt,
        actorDepartmentEn: u.actorDepartmentEn,
        actorDepartmentTa: u.actorDepartmentTa,
      })),
      dataOrigin: record.dataOrigin,
    };
  }

  private toInternalDto(record: StoredComplaintRecord, nowMs = Date.now()): InternalComplaintDto {
    const localBody = record.localBodyId ? findLocalBodyById(record.localBodyId) : null;
    return {
      referenceNumber: record.referenceNumber,
      category: record.category,
      stateCode: record.stateCode ?? 'TN',
      districtCode: record.districtCode,
      districtNameEn: record.districtNameEn,
      districtNameTa: record.districtNameTa,
      talukId: record.subdivisionId ?? null,
      localBodyId: record.localBodyId ?? null,
      localBodyNameEn: localBody?.nameEn ?? null,
      localBodyNameTa: localBody?.nameTa ?? null,
      localBodyType: record.localBodyType ?? null,
      urbanRural: record.urbanRural ?? null,
      wardId: record.wardId ?? null,
      wardLabel: record.wardLabel ?? null,
      localityId: record.localityId ?? null,
      manualLocality: record.manualLocality ?? null,
      addressLandmark: record.addressLandmark ?? null,
      location: record.location,
      description: record.description,
      status: record.status,
      priority: record.priority,
      assignedDepartmentCode: record.assignedDepartmentCode,
      assignedDepartmentEn: record.assignedDepartmentEn,
      assignedDepartmentTa: record.assignedDepartmentTa,
      assignedOfficerName: record.assignedOfficerName,
      dueAt: record.dueAt,
      isOverdue: this.isOverdue(record, nowMs),
      submittedAt: record.submittedAt,
      updatedAt: record.updatedAt,
      attachmentName: record.attachmentName,
      rowVersion: record.rowVersion,
      dataOrigin: record.dataOrigin,
      hasRecordedInspection: record.investigations.length > 0,
      hasVerifiedCorrectiveAction: record.correctiveActions.some(
        (a) => a.verificationOutcome === 'VERIFIED',
      ),
      publicUpdates: [...record.publicUpdates],
      assignments: [...record.assignments],
      investigations: [...record.investigations],
      correctiveActions: [...record.correctiveActions],
      auditTrail: [...record.auditTrail],
    };
  }

  private async findRecordOrThrow(reference: string): Promise<StoredComplaintRecord> {
    const record = await this.repository.findByReference(reference);
    if (!record) {
      throw new AppError(
        404,
        'COMPLAINT_NOT_FOUND',
        'No complaint was found with that reference number.',
      );
    }
    return record;
  }

  private assertScopeOrThrow(scope: AccessScope, record: StoredComplaintRecord): void {
    if (!this.canScopeAccessDistrict(scope, record)) {
      throw new AppError(
        403,
        'DISTRICT_ACCESS_DENIED',
        'You are not authorised to access complaints for this district.',
      );
    }
  }

  private assertVersionOrThrow(record: StoredComplaintRecord, expectedVersion: number): void {
    if (record.rowVersion !== expectedVersion) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This complaint was updated by another officer. Refresh and retry.',
      );
    }
  }

  // --- Public Citizen Portal Methods (Strictly Non-PII) ---

  async getDistricts(filters?: {
    availability?: WaterAvailabilityState;
    search?: string;
  }): Promise<PublicDistrictWaterDto[]> {
    // Fail-closed mode: never emit hardcoded district figures or demo schedules.
    if (this.repository.mode === 'UNCONFIGURED') {
      return [];
    }

    const complaints = await this.repository.listAll();
    const searchLower = filters?.search?.trim().toLowerCase() ?? '';
    const openByDistrict = new Map<string, number>();
    for (const c of complaints) {
      if (c.status !== 'RESOLVED' && !isComplaintTerminal(c.status)) {
        openByDistrict.set(c.districtCode, (openByDistrict.get(c.districtCode) ?? 0) + 1);
      }
    }

    const isDemo = this.isDemoMode();

    return DISTRICT_CATALOG.filter((d) => {
      const effectiveAvailability: WaterAvailabilityState | 'UNAVAILABLE' = isDemo
        ? d.availability
        : 'UNAVAILABLE';
      if (filters?.availability && effectiveAvailability !== filters.availability) return false;
      if (searchLower) {
        const hay = `${d.code} ${d.nameEn} ${d.nameTa} ${d.utilityNameEn}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    }).map((d) => {
      // Only explicit IN_MEMORY_DEMO mode may return schematic demonstration metrics.
      // Live POSTGRES mode returns real complaint counts alongside honest null measurements
      // until verified district supply/storage/schedule feeds are populated.
      if (!isDemo) {
        return {
          code: d.code,
          nameEn: d.nameEn,
          nameTa: d.nameTa,
          utilityNameEn: d.utilityNameEn,
          utilityNameTa: d.utilityNameTa,
          availability: 'UNAVAILABLE',
          dailySupplyMld: null,
          targetSupplyMld: null,
          attainmentPct: null,
          storageIndexPct: null,
          supplyScheduleEn: null,
          supplyScheduleTa: null,
          activeZones: null,
          openComplaints: openByDistrict.get(d.code) ?? 0,
          advisoryEn: null,
          advisoryTa: null,
          dataOrigin: 'SYSTEM',
        };
      }

      return {
        code: d.code,
        nameEn: d.nameEn,
        nameTa: d.nameTa,
        utilityNameEn: d.utilityNameEn,
        utilityNameTa: d.utilityNameTa,
        availability: d.availability,
        dailySupplyMld: d.dailySupplyMld,
        targetSupplyMld: d.targetSupplyMld,
        attainmentPct: Math.round((d.dailySupplyMld / d.targetSupplyMld) * 1000) / 10,
        storageIndexPct: d.storageIndexPct,
        supplyScheduleEn: d.supplyScheduleEn,
        supplyScheduleTa: d.supplyScheduleTa,
        activeZones: d.activeZones,
        openComplaints: openByDistrict.get(d.code) ?? 0,
        advisoryEn: d.advisoryEn,
        advisoryTa: d.advisoryTa,
        dataOrigin: 'SYNTHETIC_DEMO',
      };
    });
  }

  getAnnouncements(category?: AnnouncementCategory): PublicAnnouncementDto[] {
    // Only explicit IN_MEMORY_DEMO mode may serve seeded announcements.
    // Verified persistent announcement storage is not yet populated in PostgreSQL.
    if (!this.isDemoMode()) {
      return [];
    }
    const list = category
      ? ANNOUNCEMENTS_SEED.filter((a) => a.category === category)
      : [...ANNOUNCEMENTS_SEED];
    return list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  async getOverview(): Promise<PublicWaterOverviewDto> {
    if (this.repository.mode === 'UNCONFIGURED') {
      return {
        totalDistricts: 0,
        totalZones: null,
        totalSupplyMld: null,
        totalTargetMld: null,
        averageAttainmentPct: null,
        normalDistricts: 0,
        limitedDistricts: 0,
        alertDistricts: 0,
        activeAnnouncements: 0,
        openComplaints: 0,
        resolvedComplaints: 0,
        lastUpdatedAt: new Date().toISOString(),
        dataOrigin: 'SYSTEM',
        dataAvailable: false,
        persistenceMode: 'UNCONFIGURED',
      };
    }

    const [districts, complaints] = await Promise.all([
      this.getDistricts(),
      this.repository.listAll(),
    ]);
    const openComplaints = complaints.filter(
      (c) => c.status !== 'RESOLVED' && !isComplaintTerminal(c.status),
    ).length;
    const resolvedComplaints = complaints.length - openComplaints;
    const isDemo = this.isDemoMode();

    if (!isDemo) {
      return {
        totalDistricts: districts.length,
        totalZones: null,
        totalSupplyMld: null,
        totalTargetMld: null,
        averageAttainmentPct: null,
        normalDistricts: 0,
        limitedDistricts: 0,
        alertDistricts: 0,
        activeAnnouncements: 0,
        openComplaints,
        resolvedComplaints,
        lastUpdatedAt: new Date().toISOString(),
        dataOrigin: 'MANUAL_ENTRY',
        dataAvailable: false,
        persistenceMode: 'POSTGRES',
      };
    }

    const totalSupplyMld = districts.reduce((sum, d) => sum + (d.dailySupplyMld ?? 0), 0);
    const totalTargetMld = districts.reduce((sum, d) => sum + (d.targetSupplyMld ?? 0), 0);

    return {
      totalDistricts: districts.length,
      totalZones: districts.reduce((sum, d) => sum + (d.activeZones ?? 0), 0),
      totalSupplyMld,
      totalTargetMld,
      averageAttainmentPct:
        totalTargetMld > 0 ? Math.round((totalSupplyMld / totalTargetMld) * 1000) / 10 : 0,
      normalDistricts: districts.filter((d) => d.availability === 'NORMAL').length,
      limitedDistricts: districts.filter((d) => d.availability === 'LIMITED').length,
      alertDistricts: districts.filter((d) => d.availability === 'ALERT').length,
      activeAnnouncements: ANNOUNCEMENTS_SEED.length,
      openComplaints,
      resolvedComplaints,
      lastUpdatedAt: new Date().toISOString(),
      dataOrigin: 'SYNTHETIC_DEMO',
      dataAvailable: true,
      persistenceMode: 'IN_MEMORY_DEMO',
    };
  }

  async submitComplaint(input: CreateCitizenComplaintInput): Promise<CitizenComplaintDto> {
    const validated = validateLocationHierarchy({
      stateCode: input.stateCode,
      districtCode: input.districtCode,
      talukId: input.talukId,
      localBodyId: input.localBodyId,
      localBodyType: input.localBodyType,
      urbanRural: input.urbanRural,
      wardId: input.wardId,
      localityId: input.localityId,
    });
    if (!validated.valid) {
      throw new AppError(400, validated.code, validated.message);
    }

    const demoCatalogEntry = DISTRICT_CATALOG.find((d) => d.code === validated.district.code);
    const assignedDepartmentEn = validated.localBody
      ? `${validated.localBody.nameEn} — Water Intake Desk`
      : demoCatalogEntry
        ? `${demoCatalogEntry.utilityNameEn} — Intake Desk`
        : `${validated.district.nameEn} District Water Cell — Intake Desk`;
    const assignedDepartmentTa = validated.localBody
      ? `${validated.localBody.nameTa} — குடிநீர் வரவேற்புப் பிரிவு`
      : demoCatalogEntry
        ? `${demoCatalogEntry.utilityNameTa} — வரவேற்புப் பிரிவு`
        : `${validated.district.nameTa} மாவட்ட குடிநீர் பிரிவு — வரவேற்பு`;

    const nowIso = new Date().toISOString();
    const created = await this.repository.create({
      category: input.category,
      districtId: resolveSeedDistrictIdOrNull(validated.district.code),
      districtCode: validated.district.code,
      districtNameEn: validated.district.nameEn,
      districtNameTa: validated.district.nameTa,
      stateCode: validated.stateCode,
      subdivisionId: validated.subdivision?.id ?? null,
      localBodyId: validated.localBody?.id ?? null,
      localBodyType: validated.localBodyType,
      urbanRural: validated.urbanRural,
      wardId: validated.ward?.id ?? null,
      wardLabel: input.wardLabel?.trim() || null,
      localityId: validated.locality?.id ?? null,
      manualLocality: input.manualLocality?.trim() || null,
      addressLandmark: input.addressLandmark?.trim() || null,
      location: input.location,
      description: input.description,
      priority: defaultPriorityForCategory(input.category),
      assignedDepartmentEn,
      assignedDepartmentTa,
      dueAt: computeDefaultDueAt(nowIso, input.category),
      attachmentName: input.attachmentName ?? null,
      attachmentMimeType: input.attachmentMimeType ?? null,
      attachmentSizeBytes: input.attachmentSizeBytes ?? null,
      dataOrigin: this.getDefaultDataOrigin(),
      initialUpdate: {
        status: 'SUBMITTED',
        milestoneKey: 'RECEIVED',
        noteEn: 'Report received and queued for review with reference __REF__.',
        noteTa: 'புகார் பெறப்பட்டு __REF__ குறிப்பு எண்ணுடன் ஆய்வுக்கு அனுப்பப்பட்டுள்ளது.',
        updatedAt: nowIso,
        actorDepartmentEn: 'NEERGUARD Citizen Desk',
        actorDepartmentTa: 'நீர்கார்ட் குடிமக்கள் உதவி மையம்',
      },
      initialAudit: {
        actorUserId: 'citizen-public',
        actorRole: 'CITIZEN',
        action: 'COMPLAINT_SUBMITTED',
        previousState: null,
        newState: 'SUBMITTED',
        reason: null,
        timestamp: nowIso,
      },
    });

    return this.toPublicDto(created);
  }

  async trackComplaint(reference: string): Promise<CitizenComplaintDto | null> {
    const record = await this.repository.findByReference(reference);
    return record ? this.toPublicDto(record) : null;
  }

  async getComplaintsSummary(): Promise<CitizenComplaintsSummaryDto> {
    const complaints = await this.repository.listAll();
    const byCategory = COMPLAINT_CATEGORIES.reduce(
      (acc, cat) => {
        acc[cat] = 0;
        return acc;
      },
      {} as Record<ComplaintCategory, number>,
    );

    let openCount = 0;
    let inProgressCount = 0;
    let resolvedCount = 0;

    for (const c of complaints) {
      byCategory[c.category] += 1;
      if (c.status === 'RESOLVED' || isComplaintTerminal(c.status)) {
        resolvedCount += 1;
      } else {
        openCount += 1;
        if (
          c.status === 'ASSIGNED' ||
          c.status === 'INVESTIGATION_IN_PROGRESS' ||
          c.status === 'ACTION_REQUIRED'
        ) {
          inProgressCount += 1;
        }
      }
    }

    const recent = complaints.slice(0, 6).map((c) => ({
      referenceNumber: c.referenceNumber,
      category: c.category,
      districtCode: c.districtCode,
      districtNameEn: c.districtNameEn,
      districtNameTa: c.districtNameTa,
      location: c.location,
      status: c.status,
      assignedDepartmentEn: c.assignedDepartmentEn,
      assignedDepartmentTa: c.assignedDepartmentTa,
      submittedAt: c.submittedAt,
      dataOrigin: c.dataOrigin,
    }));

    return {
      total: complaints.length,
      openCount,
      inProgressCount,
      resolvedCount,
      byCategory,
      recent,
      dataOrigin: this.getDefaultDataOrigin(),
    };
  }

  // --- Authenticated Complaint Operations Methods ---

  getDepartments(): readonly ComplaintDepartmentOptionDto[] {
    return COMPLAINT_DEPARTMENTS;
  }

  async listComplaintsForOps(
    scope: AccessScope,
    filters: ComplaintOpsFilterQuery = {},
  ): Promise<ComplaintOpsListDto> {
    const nowMs = Date.now();
    const complaints = await this.repository.listAll();
    const scoped = complaints.filter((c) => this.canScopeAccessDistrict(scope, c));

    const metrics: ComplaintOpsMetricsDto = {
      total: scoped.length,
      newCount: scoped.filter((c) => c.status === 'SUBMITTED').length,
      underReviewCount: scoped.filter((c) => c.status === 'UNDER_REVIEW' || c.status === 'ACCEPTED')
        .length,
      assignedCount: scoped.filter((c) => c.status === 'ASSIGNED').length,
      inInvestigationCount: scoped.filter(
        (c) => c.status === 'INVESTIGATION_IN_PROGRESS' || c.status === 'ACTION_REQUIRED',
      ).length,
      resolvedCount: scoped.filter((c) => c.status === 'RESOLVED' || c.status === 'CLOSED').length,
      overdueCount: scoped.filter((c) => this.isOverdue(c, nowMs)).length,
    };

    const searchLower = filters.search?.trim().toLowerCase() ?? '';
    const fromMs = filters.fromDate ? new Date(filters.fromDate).getTime() : NaN;
    const toMs = filters.toDate ? new Date(`${filters.toDate}T23:59:59.999Z`).getTime() : NaN;

    const items = scoped
      .filter((c) => {
        if (filters.districtCode && c.districtCode !== filters.districtCode) return false;
        if (filters.category && c.category !== filters.category) return false;
        if (filters.status && c.status !== filters.status) return false;
        if (filters.priority && c.priority !== filters.priority) return false;
        if (
          filters.assignedDepartment &&
          c.assignedDepartmentCode !== filters.assignedDepartment
        ) {
          return false;
        }
        const subMs = new Date(c.submittedAt).getTime();
        if (Number.isFinite(fromMs) && subMs < fromMs) return false;
        if (Number.isFinite(toMs) && subMs > toMs) return false;
        if (searchLower) {
          const hay = `${c.referenceNumber} ${c.location} ${c.districtNameEn} ${c.assignedDepartmentEn}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .map((c) => this.toInternalDto(c, nowMs));

    return {
      metrics,
      items,
      dataOrigin: this.getDefaultDataOrigin(),
    };
  }

  async getComplaintForOps(scope: AccessScope, reference: string): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    return this.toInternalDto(record);
  }

  async getAuditTrailForOps(
    scope: AccessScope,
    reference: string,
  ): Promise<readonly ComplaintAuditEventDto[]> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    return [...record.auditTrail];
  }

  async transitionComplaint(
    scope: AccessScope,
    reference: string,
    actor: ComplaintActor,
    input: TransitionComplaintInput,
  ): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    this.assertVersionOrThrow(record, input.expectedVersion);

    const prevStatus = record.status;
    if (!isComplaintTransitionAllowed(prevStatus, input.targetStatus)) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Cannot transition complaint from ${prevStatus} to ${input.targetStatus}.`,
      );
    }

    if (
      isReasonRequiredForStatus(input.targetStatus) &&
      (!input.reason || input.reason.trim().length < 5)
    ) {
      throw new AppError(
        400,
        'REASON_REQUIRED',
        `A reason of at least 5 characters is required when setting status to ${input.targetStatus}.`,
      );
    }

    if (input.targetStatus === 'RESOLVED') {
      if (record.investigations.length === 0) {
        throw new AppError(
          409,
          'RESOLUTION_PRECONDITION_FAILED',
          'At least one recorded field investigation is required before resolving a complaint.',
        );
      }
      if (!record.correctiveActions.some((a) => a.verificationOutcome === 'VERIFIED')) {
        throw new AppError(
          409,
          'RESOLUTION_PRECONDITION_FAILED',
          'A verified corrective action is required before marking a complaint resolved.',
        );
      }
    }

    const nowIso = new Date().toISOString();
    const defaults = defaultPublicNoteForStatus(
      input.targetStatus,
      record.assignedDepartmentEn,
      record.assignedDepartmentTa,
    );
    const publicNoteEn = input.publicNoteEn?.trim() || defaults.noteEn;
    const publicNoteTa = input.publicNoteTa?.trim() || defaults.noteTa;
    const auditReason = input.reason?.trim() || input.internalRemarks?.trim() || null;

    const updated = await this.repository.applyTransition({
      complaintId: record.id,
      expectedVersion: input.expectedVersion,
      newStatus: input.targetStatus,
      updatedAt: nowIso,
      publicUpdate: {
        status: input.targetStatus,
        milestoneKey: milestoneForStatus(input.targetStatus),
        noteEn: publicNoteEn,
        noteTa: publicNoteTa,
        updatedAt: nowIso,
        actorDepartmentEn: record.assignedDepartmentEn,
        actorDepartmentTa: record.assignedDepartmentTa,
      },
      auditEvent: {
        complaintReference: record.referenceNumber,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: `STATUS_${input.targetStatus}`,
        previousState: prevStatus,
        newState: input.targetStatus,
        reason: auditReason,
        timestamp: nowIso,
      },
    });

    return this.toInternalDto(updated);
  }

  async assignComplaint(
    scope: AccessScope,
    reference: string,
    actor: ComplaintActor,
    input: AssignComplaintInput,
  ): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    this.assertVersionOrThrow(record, input.expectedVersion);

    if (isComplaintTerminal(record.status)) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Cannot assign or reassign a complaint in ${record.status} state.`,
      );
    }

    const dept = COMPLAINT_DEPARTMENTS.find((d) => d.code === input.departmentCode);
    if (!dept) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Selected department is not recognized.');
    }

    const nowIso = new Date().toISOString();
    const prevStatus = record.status;
    const isReassignment = record.assignments.length > 0;
    let nextStatus = prevStatus;

    if (!isReassignment && prevStatus === 'ACCEPTED') {
      nextStatus = 'ASSIGNED';
    } else if (!isReassignment && (prevStatus === 'SUBMITTED' || prevStatus === 'UNDER_REVIEW')) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        'Review and accept the complaint before initial department assignment.',
      );
    }

    const updated = await this.repository.applyAssignment({
      complaintId: record.id,
      expectedVersion: input.expectedVersion,
      newStatus: nextStatus,
      departmentCode: dept.code,
      departmentNameEn: dept.nameEn,
      departmentNameTa: dept.nameTa,
      assignedOfficerName: input.assignedOfficerName?.trim() || null,
      priority: input.priority,
      assignmentNote: input.assignmentNote?.trim() || null,
      assignedByUserId: actor.userId,
      assignedByRole: actor.role,
      isReassignment,
      updatedAt: nowIso,
      // Public timeline exposes department name only (never officer personal name or internal note)
      publicUpdate: {
        status: nextStatus,
        milestoneKey: 'ASSIGNED_DEPT',
        noteEn: isReassignment
          ? `Reassigned to ${dept.nameEn}.`
          : `Assigned to ${dept.nameEn} for field inspection.`,
        noteTa: isReassignment
          ? `${dept.nameTa} பிரிவுக்கு மறுஒதுக்கீடு செய்யப்பட்டது.`
          : `கள ஆய்விற்காக ${dept.nameTa} பிரிவுக்கு ஒதுக்கப்பட்டது.`,
        updatedAt: nowIso,
        actorDepartmentEn: dept.nameEn,
        actorDepartmentTa: dept.nameTa,
      },
      auditEvent: {
        complaintReference: record.referenceNumber,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: isReassignment ? 'COMPLAINT_REASSIGNED' : 'COMPLAINT_ASSIGNED',
        previousState: prevStatus,
        newState: nextStatus,
        reason: input.assignmentNote?.trim() || `Assigned to ${dept.code} (${input.priority})`,
        timestamp: nowIso,
      },
    });

    return this.toInternalDto(updated);
  }

  async recordInvestigation(
    scope: AccessScope,
    reference: string,
    actor: ComplaintActor,
    input: RecordInvestigationInput,
  ): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    this.assertVersionOrThrow(record, input.expectedVersion);

    if (
      record.status !== 'ASSIGNED' &&
      record.status !== 'INVESTIGATION_IN_PROGRESS' &&
      record.status !== 'ACTION_REQUIRED'
    ) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Field investigations can only be recorded after assignment (current state: ${record.status}).`,
      );
    }

    const nowIso = new Date().toISOString();
    const prevStatus = record.status;
    const nextStatus = prevStatus === 'ASSIGNED' ? 'INVESTIGATION_IN_PROGRESS' : prevStatus;

    const updated = await this.repository.addInvestigation({
      complaintId: record.id,
      expectedVersion: input.expectedVersion,
      newStatus: nextStatus,
      inspectionDate: input.inspectionDate,
      findings: input.findings.trim(),
      problemVerified: input.problemVerified,
      infrastructureCondition: input.infrastructureCondition,
      recommendedAction: input.recommendedAction.trim(),
      officerRemarks: input.officerRemarks?.trim() || null,
      evidenceName: input.evidenceName?.trim() || null,
      evidenceMimeType: input.evidenceMimeType ?? null,
      evidenceSizeBytes: input.evidenceSizeBytes ?? null,
      recordedByUserId: actor.userId,
      recordedByRole: actor.role,
      updatedAt: nowIso,
      publicUpdate: {
        status: nextStatus,
        milestoneKey: 'INVESTIGATION_STARTED',
        noteEn: input.problemVerified
          ? 'Field inspection completed; reported issue verified for corrective action.'
          : 'Field inspection completed; monitoring and technical review recorded.',
        noteTa: input.problemVerified
          ? 'கள ஆய்வு நிறைவடைந்தது; சீரமைப்பு நடவடிக்கைக்காகப் பிரச்சனை உறுதிப்படுத்தப்பட்டது.'
          : 'கள ஆய்வு நிறைவடைந்தது; தொழில்நுட்ப மதிப்பாய்வு பதிவு செய்யப்பட்டது.',
        updatedAt: nowIso,
        actorDepartmentEn: record.assignedDepartmentEn,
        actorDepartmentTa: record.assignedDepartmentTa,
      },
      auditEvent: {
        complaintReference: record.referenceNumber,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'INVESTIGATION_RECORDED',
        previousState: prevStatus,
        newState: nextStatus,
        reason: input.problemVerified ? 'Issue verified on site' : 'Issue not confirmed on site',
        timestamp: nowIso,
      },
    });

    return this.toInternalDto(updated);
  }

  async recordCorrectiveAction(
    scope: AccessScope,
    reference: string,
    actor: ComplaintActor,
    input: RecordCorrectiveActionInput,
  ): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    this.assertVersionOrThrow(record, input.expectedVersion);

    if (
      record.status !== 'ASSIGNED' &&
      record.status !== 'INVESTIGATION_IN_PROGRESS' &&
      record.status !== 'ACTION_REQUIRED'
    ) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Corrective actions cannot be recorded in ${record.status} state.`,
      );
    }

    const nowIso = new Date().toISOString();
    const prevStatus = record.status;
    const nextStatus = prevStatus !== 'ACTION_REQUIRED' ? 'ACTION_REQUIRED' : prevStatus;

    const updated = await this.repository.addCorrectiveAction({
      complaintId: record.id,
      expectedVersion: input.expectedVersion,
      newStatus: nextStatus,
      actionDescription: input.actionDescription.trim(),
      startDate: input.startDate,
      completionDate: input.completionDate?.trim() || null,
      workStatus: input.workStatus,
      remarks: input.remarks?.trim() || null,
      recordedByUserId: actor.userId,
      recordedByRole: actor.role,
      updatedAt: nowIso,
      publicUpdate: {
        status: nextStatus,
        milestoneKey: 'ACTION_UNDERWAY',
        noteEn:
          input.workStatus === 'COMPLETED'
            ? 'Corrective work completed; awaiting official verification.'
            : 'Corrective maintenance action underway.',
        noteTa:
          input.workStatus === 'COMPLETED'
            ? 'சீரமைப்புப் பணி நிறைவடைந்தது; அதிகாரப்பூர்வ சரிபார்ப்பிற்குக் காத்திருக்கிறது.'
            : 'சீரமைப்புப் பணி நடைபெற்று வருகிறது.',
        updatedAt: nowIso,
        actorDepartmentEn: record.assignedDepartmentEn,
        actorDepartmentTa: record.assignedDepartmentTa,
      },
      auditEvent: {
        complaintReference: record.referenceNumber,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'CORRECTIVE_ACTION_RECORDED',
        previousState: prevStatus,
        newState: nextStatus,
        reason: `Work status: ${input.workStatus}`,
        timestamp: nowIso,
      },
    });

    return this.toInternalDto(updated);
  }

  async verifyCorrectiveAction(
    scope: AccessScope,
    reference: string,
    actionId: string,
    actor: ComplaintActor,
    input: VerifyCorrectiveActionInput,
  ): Promise<InternalComplaintDto> {
    const record = await this.findRecordOrThrow(reference);
    this.assertScopeOrThrow(scope, record);
    this.assertVersionOrThrow(record, input.expectedVersion);

    const action = record.correctiveActions.find((a) => a.id === actionId);
    if (!action) {
      throw new AppError(404, 'ACTION_NOT_FOUND', 'Corrective action record was not found.');
    }

    // Enforce separation of duties: recorder cannot verify their own work
    if (action.recordedByUserId === actor.userId) {
      throw new AppError(
        403,
        'SELF_VERIFICATION_FORBIDDEN',
        'A different authorised officer must verify a corrective action.',
      );
    }

    const nowIso = new Date().toISOString();
    const updated = await this.repository.verifyCorrectiveAction({
      complaintId: record.id,
      actionId,
      expectedVersion: input.expectedVersion,
      outcome: input.outcome,
      verificationNotes: input.verificationNotes.trim(),
      verifiedByUserId: actor.userId,
      verifiedByRole: actor.role,
      updatedAt: nowIso,
      auditEvent: {
        complaintReference: record.referenceNumber,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action:
          input.outcome === 'VERIFIED'
            ? 'CORRECTIVE_ACTION_VERIFIED'
            : 'CORRECTIVE_ACTION_REWORK_REQUIRED',
        previousState: record.status,
        newState: record.status,
        reason: input.verificationNotes.trim(),
        timestamp: nowIso,
      },
    });

    return this.toInternalDto(updated);
  }
}

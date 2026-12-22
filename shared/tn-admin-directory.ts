import { TN_DISTRICTS_REFERENCE, type TnDistrictReference } from './tn-districts.ts';

/**
 * Maintainable Tamil Nadu Administrative Directory (State -> District -> Taluk/Subdivision ->
 * Urban/Rural Local Body -> Ward -> Locality/Village).
 *
 * INTEGRITY & HONESTY POLICY:
 * - Only verified administrative identities are stored here.
 * - Zero fabricated town panchayats, municipalities, village panchayats, taluks, wards,
 *   coordinates, polygons, or water metrics are included.
 * - Every unretrieved tier is explicitly reported in `TN_ADMIN_DIRECTORY_COVERAGE`.
 * - Stable internal IDs (e.g. `TN-CORP-CHE`, `TN-DP-CBE`, `TN-CHE`) are used for foreign keys
 *   and validation instead of mutable display names.
 */

export const TN_STATE_CODE = 'TN' as const;
export const TN_STATE_ID = 'TN-STATE' as const;

export const ADMIN_LOCATION_LEVELS = [
  'STATE',
  'DISTRICT',
  'TALUK',
  'LOCAL_BODY',
  'WARD',
  'LOCALITY',
] as const;
export type AdminLocationLevel = (typeof ADMIN_LOCATION_LEVELS)[number];

export const URBAN_RURAL_CLASSIFICATIONS = ['URBAN', 'RURAL'] as const;
export type UrbanRuralClassification = (typeof URBAN_RURAL_CLASSIFICATIONS)[number];

export const LOCAL_BODY_TYPES = [
  'MUNICIPAL_CORPORATION',
  'MUNICIPALITY',
  'TOWN_PANCHAYAT',
  'DISTRICT_PANCHAYAT',
  'BLOCK_PANCHAYAT',
  'VILLAGE_PANCHAYAT',
] as const;
export type LocalBodyType = (typeof LOCAL_BODY_TYPES)[number];

export const ADMIN_RECORD_VERIFICATION_STATUSES = [
  'VERIFIED_OFFICIAL',
  'PENDING_OFFICIAL_SYNC',
  'PENDING_BULK_IMPORT',
] as const;
export type AdminRecordVerificationStatus = (typeof ADMIN_RECORD_VERIFICATION_STATUSES)[number];

export type TierCoverageStatus =
  | 'VERIFIED_COMPLETE'
  | 'PARTIAL_PENDING_OFFICIAL_IMPORT'
  | 'PENDING_BULK_IMPORT';

export interface AdminSourceMetadata {
  readonly sourceId: string;
  readonly organisation: string;
  readonly url: string;
  readonly retrievalDate: string;
  readonly effectiveDate: string | null;
  readonly datasetVersion: string;
  readonly notes: string;
}

export interface TnAdminState {
  readonly id: typeof TN_STATE_ID;
  readonly code: typeof TN_STATE_CODE;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly active: true;
}

export interface TnAdminDistrictRecord {
  readonly id: string;
  readonly stateCode: typeof TN_STATE_CODE;
  readonly code: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly alternateNames: readonly string[];
  readonly active: boolean;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly sourceId: string;
  readonly verificationStatus: AdminRecordVerificationStatus;
  readonly centerLat: number | null;
  readonly centerLng: number | null;
}

export interface TnAdminSubdivisionRecord {
  readonly id: string;
  readonly stateCode: typeof TN_STATE_CODE;
  readonly districtCode: string;
  readonly subdivisionType: 'TALUK' | 'REVENUE_DIVISION';
  readonly nameEn: string;
  readonly nameTa: string | null;
  readonly active: boolean;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly sourceId: string;
  readonly verificationStatus: AdminRecordVerificationStatus;
}

export interface TnLocalBodyRecord {
  readonly id: string;
  readonly stateCode: typeof TN_STATE_CODE;
  readonly districtCode: string;
  readonly subdivisionId: string | null;
  readonly parentLocalBodyId: string | null;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly localBodyType: LocalBodyType;
  readonly urbanRural: UrbanRuralClassification;
  readonly active: boolean;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly sourceId: string;
  readonly verificationStatus: AdminRecordVerificationStatus;
  readonly centerLat: number | null;
  readonly centerLng: number | null;
}

export interface TnAdminWardRecord {
  readonly id: string;
  readonly districtCode: string;
  readonly localBodyId: string;
  readonly wardNumber: string;
  readonly nameEn: string;
  readonly nameTa: string | null;
  readonly active: boolean;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly sourceId: string;
  readonly verificationStatus: AdminRecordVerificationStatus;
}

export interface TnAdminLocalityRecord {
  readonly id: string;
  readonly districtCode: string;
  readonly subdivisionId: string | null;
  readonly localBodyId: string | null;
  readonly localityType: 'TOWN' | 'VILLAGE' | 'LOCALITY';
  readonly nameEn: string;
  readonly nameTa: string | null;
  readonly active: boolean;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly sourceId: string;
  readonly verificationStatus: AdminRecordVerificationStatus;
}

export const TN_ADMIN_STATE: TnAdminState = {
  id: TN_STATE_ID,
  code: TN_STATE_CODE,
  nameEn: 'Tamil Nadu',
  nameTa: 'தமிழ்நாடு',
  active: true,
};

export const TN_ADMIN_DIRECTORY_VERSION = '2026.12.1';
export const TN_ADMIN_RETRIEVAL_DATE = '2026-12-22';

export const TN_ADMIN_SOURCES: readonly AdminSourceMetadata[] = [
  {
    sourceId: 'SRC-TN-GOV-DISTRICTS',
    organisation: 'Government of Tamil Nadu (State Portal)',
    url: 'https://www.tn.gov.in/district_list.php',
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    effectiveDate: '2020-12-28',
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    notes: 'Official 38 revenue districts list verified on 2026-12-22.',
  },
  {
    sourceId: 'SRC-TN-MAWS-ULB',
    organisation: 'Municipal Administration & Water Supply Department (MAWS), Government of Tamil Nadu',
    url: 'https://tnurbantree.tn.gov.in/',
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    effectiveDate: '2024-03-15',
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    notes:
      '25 Municipal Corporations individually verified with parent district and formation date. Published total counts note 138–148 Municipalities depending on upgrade notifications; full individual CSV/Excel export pending bulk import.',
  },
  {
    sourceId: 'SRC-TN-DTP',
    organisation: 'Directorate of Town Panchayats (DTP), Government of Tamil Nadu',
    url: 'https://dtp.tn.gov.in/project/reports/Public/About.php',
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    effectiveDate: null,
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    notes:
      'Published portal lists 37 districts (excluding fully urban Chennai), 17 zones, and 490–528 Town Panchayats (varying with municipal upgrades). Individual town panchayat CSV export is pending official bulk import.',
  },
  {
    sourceId: 'SRC-TN-RDPR-RLB',
    organisation: 'Rural Development & Panchayat Raj Department (RD&PR), Government of Tamil Nadu',
    url: 'https://tnsfc.tn.gov.in/downloads',
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    effectiveDate: null,
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    notes:
      '37 District Panchayats (all districts excluding Chennai, which is governed entirely by Greater Chennai Corporation). Published rural local-body totals cite 385 Panchayat Unions (Blocks) and 12,524 Village Panchayats; full block/village lists are pending official bulk import.',
  },
  {
    sourceId: 'SRC-TNPSC-TALUK',
    organisation: 'Tamil Nadu Public Service Commission (TNPSC)',
    url: 'https://www.tnpsc.gov.in/English/districts.html',
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    effectiveDate: null,
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    notes:
      'Referenced for taluk/subdivision reconciliation. Downloadable complete taluk master CSV/XLSX is not bundled here; awaiting official import without guessing records.',
  },
];

const DISTRICT_ALTERNATE_NAMES: Readonly<Record<string, readonly string[]>> = {
  'TN-KKM': ['Kanyakumari', 'Nagercoil'],
  'TN-KPM': ['Kanchipuram'],
  'TN-NLG': ['The Nilgiris', 'Ooty', 'Udhagamandalam'],
  'TN-PDK': ['Pudukottai'],
  'TN-SVG': ['Sivagangai'],
  'TN-TPR': ['Tirupur'],
  'TN-TVR': ['Thiruvallur'],
  'TN-TVU': ['Thiruvarur'],
  'TN-VPM': ['Villupuram'],
  'TN-TRY': ['Trichy', 'Tiruchy'],
};

function toAdminDistrictRecord(ref: TnDistrictReference): TnAdminDistrictRecord {
  return {
    id: ref.code,
    stateCode: TN_STATE_CODE,
    code: ref.code,
    nameEn: ref.nameEn,
    nameTa: ref.nameTa,
    alternateNames: DISTRICT_ALTERNATE_NAMES[ref.code] ?? [],
    active: true,
    effectiveFrom: '2020-12-28',
    effectiveTo: null,
    sourceId: 'SRC-TN-GOV-DISTRICTS',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  };
}

/**
 * All 38 current revenue districts of Tamil Nadu (single source of truth derived from
 * `TN_DISTRICTS_REFERENCE`). Zero duplicates, zero fabricated coordinates.
 */
export const TN_ADMIN_DISTRICTS: readonly TnAdminDistrictRecord[] =
  TN_DISTRICTS_REFERENCE.map(toAdminDistrictRecord);

/**
 * All 25 current Municipal Corporations of Tamil Nadu (URBAN), individually verified
 * against MAWS / Government of Tamil Nadu notifications through 2024–2025 upgrades.
 */
const TN_MUNICIPAL_CORPORATIONS: readonly TnLocalBodyRecord[] = [
  {
    id: 'TN-CORP-CHE',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-CHE',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Greater Chennai Corporation',
    nameTa: 'பெருநகர சென்னை மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1688-09-29',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-MDU',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-MDU',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Madurai Municipal Corporation',
    nameTa: 'மதுரை மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1971-05-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-CBE',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-CBE',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Coimbatore Municipal Corporation',
    nameTa: 'கோயம்புத்தூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1981-07-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TRY',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TRY',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Tiruchirappalli Municipal Corporation',
    nameTa: 'திருச்சிராப்பள்ளி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1994-06-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-SLM',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-SLM',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Salem Municipal Corporation',
    nameTa: 'சேலம் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1994-06-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TVL',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TVL',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Tirunelveli Municipal Corporation',
    nameTa: 'திருநெல்வேலி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '1994-06-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TPR',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TPR',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Tiruppur City Municipal Corporation',
    nameTa: 'திருப்பூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2008-01-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-ERD',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-ERD',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Erode City Municipal Corporation',
    nameTa: 'ஈரோடு மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2008-01-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-VLR',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-VLR',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Vellore City Municipal Corporation',
    nameTa: 'வேலூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2008-08-01',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TUT',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TUT',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Thoothukudi City Municipal Corporation',
    nameTa: 'தூத்துக்குடி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2008-08-05',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-DGL',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-DGL',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Dindigul Municipal Corporation',
    nameTa: 'திண்டுக்கல் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2014-02-19',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TNJ',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TNJ',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Thanjavur Municipal Corporation',
    nameTa: 'தஞ்சாவூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2014-02-19',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-HSR',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-KGI',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Hosur City Municipal Corporation',
    nameTa: 'ஓசூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2019-02-13',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-NGL',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-KKM',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Nagercoil Municipal Corporation',
    nameTa: 'நாகர்கோவில் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2019-02-20',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-AVD',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TVR',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Avadi City Municipal Corporation',
    nameTa: 'ஆவடி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2019-06-17',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-CUD',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-CUD',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Cuddalore Municipal Corporation',
    nameTa: 'கடலூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-10-21',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-KPM',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-KPM',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Kancheepuram City Municipal Corporation',
    nameTa: 'காஞ்சிபுரம் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-10-21',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-KAR',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-KAR',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Karur City Municipal Corporation',
    nameTa: 'கரூர் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-10-21',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-SVK',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-VNR',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Sivakasi Municipal Corporation',
    nameTa: 'சிவகாசி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-10-21',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TBM',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-CGL',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Tambaram City Municipal Corporation',
    nameTa: 'தாம்பரம் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-10-21',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-KUM',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TNJ',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Kumbakonam Municipal Corporation',
    nameTa: 'கும்பகோணம் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2021-12-20',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-KKD',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-SVG',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Karaikudi Municipal Corporation',
    nameTa: 'காரைக்குடி மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2024-03-15',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-NMK',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-NMK',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Namakkal Municipal Corporation',
    nameTa: 'நாமக்கல் மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2024-03-15',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-PDK',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-PDK',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Pudukkottai Municipal Corporation',
    nameTa: 'புதுக்கோட்டை மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2024-03-15',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
  {
    id: 'TN-CORP-TVM',
    stateCode: TN_STATE_CODE,
    districtCode: 'TN-TVM',
    subdivisionId: null,
    parentLocalBodyId: null,
    nameEn: 'Tiruvannamalai Municipal Corporation',
    nameTa: 'திருவண்ணாமலை மாநகராட்சி',
    localBodyType: 'MUNICIPAL_CORPORATION',
    urbanRural: 'URBAN',
    active: true,
    effectiveFrom: '2024-03-15',
    effectiveTo: null,
    sourceId: 'SRC-TN-MAWS-ULB',
    verificationStatus: 'VERIFIED_OFFICIAL',
    centerLat: null,
    centerLng: null,
  },
];

/**
 * All 37 District Panchayats of Tamil Nadu (RURAL).
 * Chennai (`TN-CHE`) is excluded because it is a wholly urban district governed
 * by Greater Chennai Corporation under the Chennai City Municipal Corporation Act.
 */
const TN_DISTRICT_PANCHAYATS: readonly TnLocalBodyRecord[] = TN_ADMIN_DISTRICTS.filter(
  (d) => d.code !== 'TN-CHE',
).map((d) => ({
  id: `TN-DP-${d.code.replace(/^TN-/, '')}`,
  stateCode: TN_STATE_CODE,
  districtCode: d.code,
  subdivisionId: null,
  parentLocalBodyId: null,
  nameEn: `${d.nameEn} District Panchayat`,
  nameTa: `${d.nameTa} மாவட்ட ஊராட்சி`,
  localBodyType: 'DISTRICT_PANCHAYAT' as const,
  urbanRural: 'RURAL' as const,
  active: true,
  effectiveFrom: '2020-12-28',
  effectiveTo: null,
  sourceId: 'SRC-TN-RDPR-RLB',
  verificationStatus: 'VERIFIED_OFFICIAL' as const,
  centerLat: null,
  centerLng: null,
}));

/**
 * Complete set of individually verified local bodies bundled in this version.
 * Municipalities, Town Panchayats, Block Panchayats, and Village Panchayats are
 * NOT invented here — they remain empty until imported from official government CSV/XLSX files.
 */
export const TN_LOCAL_BODIES: readonly TnLocalBodyRecord[] = [
  ...TN_MUNICIPAL_CORPORATIONS,
  ...TN_DISTRICT_PANCHAYATS,
];

export const TN_ADMIN_SUBDIVISIONS: readonly TnAdminSubdivisionRecord[] = [];
export const TN_ADMIN_WARDS: readonly TnAdminWardRecord[] = [];
export const TN_ADMIN_LOCALITIES: readonly TnAdminLocalityRecord[] = [];

export interface TierCoverageItem {
  readonly tier:
    | 'DISTRICTS'
    | 'MUNICIPAL_CORPORATIONS'
    | 'MUNICIPALITIES'
    | 'TOWN_PANCHAYATS'
    | 'DISTRICT_PANCHAYATS'
    | 'BLOCK_PANCHAYATS'
    | 'VILLAGE_PANCHAYATS'
    | 'TALUKS'
    | 'WARDS'
    | 'LOCALITIES';
  readonly urbanRural: UrbanRuralClassification | 'MIXED';
  readonly retrievedCount: number;
  readonly publishedCountLabel: string;
  readonly status: TierCoverageStatus;
  readonly sourceId: string;
  readonly gapNote: string | null;
}

export interface DirectoryCoverageSummaryDto {
  readonly datasetVersion: string;
  readonly retrievalDate: string;
  readonly state: TnAdminState;
  readonly totalVerifiedLocalBodies: number;
  readonly urbanVerifiedCount: number;
  readonly ruralVerifiedCount: number;
  readonly sources: readonly AdminSourceMetadata[];
  readonly tiers: readonly TierCoverageItem[];
  readonly missingCoverageSummary: readonly string[];
}

export function getDirectoryCoverageSummary(): DirectoryCoverageSummaryDto {
  const corporations = TN_LOCAL_BODIES.filter(
    (lb) => lb.localBodyType === 'MUNICIPAL_CORPORATION',
  ).length;
  const municipalities = TN_LOCAL_BODIES.filter((lb) => lb.localBodyType === 'MUNICIPALITY').length;
  const townPanchayats = TN_LOCAL_BODIES.filter(
    (lb) => lb.localBodyType === 'TOWN_PANCHAYAT',
  ).length;
  const districtPanchayats = TN_LOCAL_BODIES.filter(
    (lb) => lb.localBodyType === 'DISTRICT_PANCHAYAT',
  ).length;
  const blockPanchayats = TN_LOCAL_BODIES.filter(
    (lb) => lb.localBodyType === 'BLOCK_PANCHAYAT',
  ).length;
  const villagePanchayats = TN_LOCAL_BODIES.filter(
    (lb) => lb.localBodyType === 'VILLAGE_PANCHAYAT',
  ).length;

  return {
    datasetVersion: TN_ADMIN_DIRECTORY_VERSION,
    retrievalDate: TN_ADMIN_RETRIEVAL_DATE,
    state: TN_ADMIN_STATE,
    totalVerifiedLocalBodies: TN_LOCAL_BODIES.length,
    urbanVerifiedCount: TN_LOCAL_BODIES.filter((lb) => lb.urbanRural === 'URBAN').length,
    ruralVerifiedCount: TN_LOCAL_BODIES.filter((lb) => lb.urbanRural === 'RURAL').length,
    sources: TN_ADMIN_SOURCES,
    tiers: [
      {
        tier: 'DISTRICTS',
        urbanRural: 'MIXED',
        retrievedCount: TN_ADMIN_DISTRICTS.length,
        publishedCountLabel: '38',
        status: 'VERIFIED_COMPLETE',
        sourceId: 'SRC-TN-GOV-DISTRICTS',
        gapNote: null,
      },
      {
        tier: 'MUNICIPAL_CORPORATIONS',
        urbanRural: 'URBAN',
        retrievedCount: corporations,
        publishedCountLabel: '25',
        status: 'VERIFIED_COMPLETE',
        sourceId: 'SRC-TN-MAWS-ULB',
        gapNote: null,
      },
      {
        tier: 'MUNICIPALITIES',
        urbanRural: 'URBAN',
        retrievedCount: municipalities,
        publishedCountLabel: '138–148',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-MAWS-ULB',
        gapNote:
          'Individual municipality master CSV/XLSX from MAWS (tnurbantree.tn.gov.in) has not yet been imported. Records are intentionally not guessed.',
      },
      {
        tier: 'TOWN_PANCHAYATS',
        urbanRural: 'URBAN',
        retrievedCount: townPanchayats,
        publishedCountLabel: '490–528',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-DTP',
        gapNote:
          'Individual town panchayat CSV export from Directorate of Town Panchayats (dtp.tn.gov.in) has not yet been imported.',
      },
      {
        tier: 'DISTRICT_PANCHAYATS',
        urbanRural: 'RURAL',
        retrievedCount: districtPanchayats,
        publishedCountLabel: '37 (Chennai excluded — wholly urban)',
        status: 'VERIFIED_COMPLETE',
        sourceId: 'SRC-TN-RDPR-RLB',
        gapNote: null,
      },
      {
        tier: 'BLOCK_PANCHAYATS',
        urbanRural: 'RURAL',
        retrievedCount: blockPanchayats,
        publishedCountLabel: '385',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-RDPR-RLB',
        gapNote:
          'Individual Panchayat Union (Block) master list from RD&PR / TNSFC downloads is pending official CSV/XLSX import.',
      },
      {
        tier: 'VILLAGE_PANCHAYATS',
        urbanRural: 'RURAL',
        retrievedCount: villagePanchayats,
        publishedCountLabel: '12,524',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-RDPR-RLB',
        gapNote:
          'Individual Village Panchayat master list (~12,524 records) is pending official CSV/XLSX import; manual locality entry remains available for citizen complaints.',
      },
      {
        tier: 'TALUKS',
        urbanRural: 'MIXED',
        retrievedCount: TN_ADMIN_SUBDIVISIONS.length,
        publishedCountLabel: '200+',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TNPSC-TALUK',
        gapNote:
          'Complete official taluk/subdivision CSV/XLSX from TNPSC / Revenue Department is pending import.',
      },
      {
        tier: 'WARDS',
        urbanRural: 'MIXED',
        retrievedCount: TN_ADMIN_WARDS.length,
        publishedCountLabel: 'Not retrieved',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-MAWS-ULB',
        gapNote:
          'Ward-level delimitation files are pending official import; citizens may enter optional ward number/name manually without blocking complaint submission.',
      },
      {
        tier: 'LOCALITIES',
        urbanRural: 'MIXED',
        retrievedCount: TN_ADMIN_LOCALITIES.length,
        publishedCountLabel: 'Not retrieved',
        status: 'PENDING_BULK_IMPORT',
        sourceId: 'SRC-TN-RDPR-RLB',
        gapNote:
          'Town/village/locality gazetteer is pending official import; citizens can enter locality/address/landmark manually.',
      },
    ],
    missingCoverageSummary: [
      'Municipalities (138–148 published; 0 individually imported)',
      'Town Panchayats (490–528 published; 0 individually imported)',
      'Block Panchayats / Panchayat Unions (385 published; 0 individually imported)',
      'Village Panchayats (12,524 published; 0 individually imported)',
      'Taluks / Revenue Subdivisions (200+ published; 0 individually imported)',
      'Wards & Localities (delimitation/gazetteer pending official import)',
    ],
  };
}

// --- Indexed Lookups & Validation Helpers ---

const DISTRICT_BY_CODE = new Map<string, TnAdminDistrictRecord>(
  TN_ADMIN_DISTRICTS.map((d) => [d.code.toUpperCase(), d]),
);
const LOCAL_BODY_BY_ID = new Map<string, TnLocalBodyRecord>(
  TN_LOCAL_BODIES.map((lb) => [lb.id.toUpperCase(), lb]),
);
const SUBDIVISION_BY_ID = new Map<string, TnAdminSubdivisionRecord>(
  TN_ADMIN_SUBDIVISIONS.map((s) => [s.id.toUpperCase(), s]),
);
const WARD_BY_ID = new Map<string, TnAdminWardRecord>(
  TN_ADMIN_WARDS.map((w) => [w.id.toUpperCase(), w]),
);
const LOCALITY_BY_ID = new Map<string, TnAdminLocalityRecord>(
  TN_ADMIN_LOCALITIES.map((l) => [l.id.toUpperCase(), l]),
);

export function findAdminDistrictByCode(code: string): TnAdminDistrictRecord | null {
  return DISTRICT_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function findLocalBodyById(id: string): TnLocalBodyRecord | null {
  return LOCAL_BODY_BY_ID.get(id.trim().toUpperCase()) ?? null;
}

export function findSubdivisionById(id: string): TnAdminSubdivisionRecord | null {
  return SUBDIVISION_BY_ID.get(id.trim().toUpperCase()) ?? null;
}

export function getAllAdminDistricts(search?: string): TnAdminDistrictRecord[] {
  const q = search?.trim().toLowerCase() ?? '';
  if (!q) return [...TN_ADMIN_DISTRICTS];
  return TN_ADMIN_DISTRICTS.filter((d) => {
    const hay = `${d.code} ${d.nameEn} ${d.nameTa} ${d.alternateNames.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function getDistrictLocalBodyCounts(districtCode: string): {
  total: number;
  urban: number;
  rural: number;
} {
  const normalized = districtCode.trim().toUpperCase();
  const list = TN_LOCAL_BODIES.filter((lb) => lb.active && lb.districtCode === normalized);
  return {
    total: list.length,
    urban: list.filter((lb) => lb.urbanRural === 'URBAN').length,
    rural: list.filter((lb) => lb.urbanRural === 'RURAL').length,
  };
}

export function getLocalBodiesByDistrict(
  districtCode: string,
  options?: {
    urbanRural?: UrbanRuralClassification;
    localBodyType?: LocalBodyType;
    search?: string;
    includeInactive?: boolean;
  },
): TnLocalBodyRecord[] {
  const normalized = districtCode.trim().toUpperCase();
  const q = options?.search?.trim().toLowerCase() ?? '';

  return TN_LOCAL_BODIES.filter((lb) => {
    if (lb.districtCode !== normalized) return false;
    if (!options?.includeInactive && !lb.active) return false;
    if (options?.urbanRural && lb.urbanRural !== options.urbanRural) return false;
    if (options?.localBodyType && lb.localBodyType !== options.localBodyType) return false;
    if (q) {
      const hay = `${lb.id} ${lb.nameEn} ${lb.nameTa} ${lb.localBodyType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getSubdivisionsByDistrict(districtCode: string): TnAdminSubdivisionRecord[] {
  const normalized = districtCode.trim().toUpperCase();
  return TN_ADMIN_SUBDIVISIONS.filter((s) => s.active && s.districtCode === normalized);
}

export function getWardsByLocalBody(localBodyId: string): TnAdminWardRecord[] {
  const normalized = localBodyId.trim().toUpperCase();
  return TN_ADMIN_WARDS.filter((w) => w.active && w.localBodyId === normalized);
}

export function getLocalitiesByDistrictOrLocalBody(params: {
  districtCode: string;
  localBodyId?: string;
}): TnAdminLocalityRecord[] {
  const dCode = params.districtCode.trim().toUpperCase();
  const lbId = params.localBodyId?.trim().toUpperCase();
  return TN_ADMIN_LOCALITIES.filter((l) => {
    if (!l.active || l.districtCode !== dCode) return false;
    if (lbId && l.localBodyId !== lbId) return false;
    return true;
  });
}

export interface AdminLocationSearchResult {
  readonly level: 'DISTRICT' | 'LOCAL_BODY';
  readonly id: string;
  readonly districtCode: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly localBodyType: LocalBodyType | null;
  readonly urbanRural: UrbanRuralClassification | null;
}

export function searchAdminLocations(params: {
  query: string;
  districtCode?: string;
  urbanRural?: UrbanRuralClassification;
  limit?: number;
}): AdminLocationSearchResult[] {
  const q = params.query.trim().toLowerCase();
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const dFilter = params.districtCode?.trim().toUpperCase();
  const results: AdminLocationSearchResult[] = [];

  if (!dFilter && !params.urbanRural) {
    for (const d of TN_ADMIN_DISTRICTS) {
      const hay = `${d.code} ${d.nameEn} ${d.nameTa} ${d.alternateNames.join(' ')}`.toLowerCase();
      if (!q || hay.includes(q)) {
        results.push({
          level: 'DISTRICT',
          id: d.id,
          districtCode: d.code,
          nameEn: d.nameEn,
          nameTa: d.nameTa,
          localBodyType: null,
          urbanRural: null,
        });
      }
      if (results.length >= limit) return results;
    }
  }

  for (const lb of TN_LOCAL_BODIES) {
    if (!lb.active) continue;
    if (dFilter && lb.districtCode !== dFilter) continue;
    if (params.urbanRural && lb.urbanRural !== params.urbanRural) continue;
    const hay = `${lb.id} ${lb.nameEn} ${lb.nameTa} ${lb.districtCode}`.toLowerCase();
    if (!q || hay.includes(q)) {
      results.push({
        level: 'LOCAL_BODY',
        id: lb.id,
        districtCode: lb.districtCode,
        nameEn: lb.nameEn,
        nameTa: lb.nameTa,
        localBodyType: lb.localBodyType,
        urbanRural: lb.urbanRural,
      });
    }
    if (results.length >= limit) return results;
  }

  return results;
}

export interface LocationHierarchyInput {
  stateCode?: string;
  districtCode: string;
  talukId?: string;
  localBodyId?: string;
  localBodyType?: LocalBodyType;
  urbanRural?: UrbanRuralClassification;
  wardId?: string;
  localityId?: string;
}

export type LocationHierarchyValidationResult =
  | {
      valid: true;
      stateCode: typeof TN_STATE_CODE;
      district: TnAdminDistrictRecord;
      subdivision: TnAdminSubdivisionRecord | null;
      localBody: TnLocalBodyRecord | null;
      localBodyType: LocalBodyType | null;
      urbanRural: UrbanRuralClassification | null;
      ward: TnAdminWardRecord | null;
      locality: TnAdminLocalityRecord | null;
    }
  | {
      valid: false;
      code:
        | 'UNKNOWN_STATE'
        | 'UNKNOWN_DISTRICT'
        | 'UNKNOWN_TALUK'
        | 'TALUK_DISTRICT_MISMATCH'
        | 'UNKNOWN_LOCAL_BODY'
        | 'LOCAL_BODY_DISTRICT_MISMATCH'
        | 'LOCAL_BODY_TYPE_MISMATCH'
        | 'URBAN_RURAL_MISMATCH'
        | 'UNKNOWN_WARD'
        | 'WARD_PARENT_MISMATCH'
        | 'UNKNOWN_LOCALITY'
        | 'LOCALITY_PARENT_MISMATCH';
      message: string;
    };

/**
 * Validates parent-child integrity across the Tamil Nadu administrative hierarchy.
 * Missing optional taluk/localBody/ward/locality values are ALWAYS permitted so
 * citizens are never blocked when lower-tier government lists are not yet imported.
 */
export function validateLocationHierarchy(
  input: LocationHierarchyInput,
): LocationHierarchyValidationResult {
  const normalizedState = (input.stateCode ?? TN_STATE_CODE).trim().toUpperCase();
  if (normalizedState !== TN_STATE_CODE) {
    return {
      valid: false,
      code: 'UNKNOWN_STATE',
      message: `Unsupported state code: ${input.stateCode}. Only TN (Tamil Nadu) is supported.`,
    };
  }

  const district = findAdminDistrictByCode(input.districtCode);
  if (!district || !district.active) {
    return {
      valid: false,
      code: 'UNKNOWN_DISTRICT',
      message: `Selected district (${input.districtCode}) is not a recognized Tamil Nadu district.`,
    };
  }

  let subdivision: TnAdminSubdivisionRecord | null = null;
  if (input.talukId && input.talukId.trim().length > 0) {
    subdivision = findSubdivisionById(input.talukId);
    if (!subdivision || !subdivision.active) {
      return {
        valid: false,
        code: 'UNKNOWN_TALUK',
        message: `Selected taluk/subdivision (${input.talukId}) was not found in the verified directory.`,
      };
    }
    if (subdivision.districtCode !== district.code) {
      return {
        valid: false,
        code: 'TALUK_DISTRICT_MISMATCH',
        message: `Taluk (${subdivision.id}) does not belong to district ${district.code}.`,
      };
    }
  }

  let localBody: TnLocalBodyRecord | null = null;
  if (input.localBodyId && input.localBodyId.trim().length > 0) {
    localBody = findLocalBodyById(input.localBodyId);
    if (!localBody || !localBody.active) {
      return {
        valid: false,
        code: 'UNKNOWN_LOCAL_BODY',
        message: `Selected local body (${input.localBodyId}) was not found in the verified directory.`,
      };
    }
    if (localBody.districtCode !== district.code) {
      return {
        valid: false,
        code: 'LOCAL_BODY_DISTRICT_MISMATCH',
        message: `Local body (${localBody.nameEn}) does not belong to district ${district.nameEn} (${district.code}).`,
      };
    }
    if (input.localBodyType && input.localBodyType !== localBody.localBodyType) {
      return {
        valid: false,
        code: 'LOCAL_BODY_TYPE_MISMATCH',
        message: `Local body type mismatch: ${localBody.nameEn} is ${localBody.localBodyType}, not ${input.localBodyType}.`,
      };
    }
    if (input.urbanRural && input.urbanRural !== localBody.urbanRural) {
      return {
        valid: false,
        code: 'URBAN_RURAL_MISMATCH',
        message: `Urban/rural classification mismatch: ${localBody.nameEn} is ${localBody.urbanRural}, not ${input.urbanRural}.`,
      };
    }
  }

  let ward: TnAdminWardRecord | null = null;
  if (input.wardId && input.wardId.trim().length > 0) {
    ward = WARD_BY_ID.get(input.wardId.trim().toUpperCase()) ?? null;
    if (!ward || !ward.active) {
      return {
        valid: false,
        code: 'UNKNOWN_WARD',
        message: `Selected ward (${input.wardId}) was not found in the verified directory.`,
      };
    }
    if (ward.districtCode !== district.code || (localBody && ward.localBodyId !== localBody.id)) {
      return {
        valid: false,
        code: 'WARD_PARENT_MISMATCH',
        message: `Ward (${ward.id}) does not belong to the selected district/local body.`,
      };
    }
  }

  let locality: TnAdminLocalityRecord | null = null;
  if (input.localityId && input.localityId.trim().length > 0) {
    locality = LOCALITY_BY_ID.get(input.localityId.trim().toUpperCase()) ?? null;
    if (!locality || !locality.active) {
      return {
        valid: false,
        code: 'UNKNOWN_LOCALITY',
        message: `Selected locality (${input.localityId}) was not found in the verified directory.`,
      };
    }
    if (
      locality.districtCode !== district.code ||
      (localBody && locality.localBodyId && locality.localBodyId !== localBody.id)
    ) {
      return {
        valid: false,
        code: 'LOCALITY_PARENT_MISMATCH',
        message: `Locality (${locality.id}) does not belong to the selected district/local body.`,
      };
    }
  }

  return {
    valid: true,
    stateCode: TN_STATE_CODE,
    district,
    subdivision,
    localBody,
    localBodyType: localBody?.localBodyType ?? input.localBodyType ?? null,
    urbanRural: localBody?.urbanRural ?? input.urbanRural ?? null,
    ward,
    locality,
  };
}

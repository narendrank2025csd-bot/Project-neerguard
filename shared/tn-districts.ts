/**
 * Maintained Tamil Nadu administrative revenue district master reference (38 districts).
 *
 * IMPORTANT:
 * - Contains ONLY administrative identity metadata (code, English name, Tamil name).
 * - Contains NO synthetic water supply, storage, population, or schedule measurements.
 * - Replaces operational service dependency on `server/db/seed/districts.ts` (`SEED_DISTRICTS`).
 */

export type DistrictReferenceVerificationStatus =
  | 'PENDING_OFFICIAL_SYNC'
  | 'VERIFIED_OFFICIAL';

export interface TnDistrictReferenceMeta {
  readonly source: string;
  readonly version: string;
  readonly effectiveDate: string;
  readonly verificationStatus: DistrictReferenceVerificationStatus;
  readonly maintenancePolicy: string;
}

export interface TnDistrictReference {
  readonly code: string;
  readonly nameEn: string;
  readonly nameTa: string;
}

export const TN_DISTRICT_REFERENCE_META: TnDistrictReferenceMeta = {
  source: 'Tamil Nadu Revenue Department administrative district list (38 revenue districts)',
  version: '1.0.0',
  effectiveDate: '2026-01-01',
  verificationStatus: 'PENDING_OFFICIAL_SYNC',
  maintenancePolicy:
    'Update only from official Tamil Nadu Government Gazette / LGD (Local Government Directory) notifications and bump version + effectiveDate via reviewed pull request. Never embed synthetic water metrics or supply schedules in this reference.',
};

export const TN_DISTRICTS_REFERENCE: readonly TnDistrictReference[] = [
  { code: 'TN-ARI', nameEn: 'Ariyalur', nameTa: 'அரியலூர்' },
  { code: 'TN-CGL', nameEn: 'Chengalpattu', nameTa: 'செங்கல்பட்டு' },
  { code: 'TN-CHE', nameEn: 'Chennai', nameTa: 'சென்னை' },
  { code: 'TN-CBE', nameEn: 'Coimbatore', nameTa: 'கோயம்புத்தூர்' },
  { code: 'TN-CUD', nameEn: 'Cuddalore', nameTa: 'கடலூர்' },
  { code: 'TN-DMP', nameEn: 'Dharmapuri', nameTa: 'தர்மபுரி' },
  { code: 'TN-DGL', nameEn: 'Dindigul', nameTa: 'திண்டுக்கல்' },
  { code: 'TN-ERD', nameEn: 'Erode', nameTa: 'ஈரோடு' },
  { code: 'TN-KLK', nameEn: 'Kallakurichi', nameTa: 'கள்ளக்குறிச்சி' },
  { code: 'TN-KPM', nameEn: 'Kancheepuram', nameTa: 'காஞ்சிபுரம்' },
  { code: 'TN-KKM', nameEn: 'Kanniyakumari', nameTa: 'கன்னியாகுமரி' },
  { code: 'TN-KAR', nameEn: 'Karur', nameTa: 'கரூர்' },
  { code: 'TN-KGI', nameEn: 'Krishnagiri', nameTa: 'கிருஷ்ணகிரி' },
  { code: 'TN-MDU', nameEn: 'Madurai', nameTa: 'மதுரை' },
  { code: 'TN-MYD', nameEn: 'Mayiladuthurai', nameTa: 'மயிலாடுதுறை' },
  { code: 'TN-NGP', nameEn: 'Nagapattinam', nameTa: 'நாகப்பட்டினம்' },
  { code: 'TN-NMK', nameEn: 'Namakkal', nameTa: 'நாமக்கல்' },
  { code: 'TN-NLG', nameEn: 'Nilgiris', nameTa: 'நீலகிரி' },
  { code: 'TN-PBR', nameEn: 'Perambalur', nameTa: 'பெரம்பலூர்' },
  { code: 'TN-PDK', nameEn: 'Pudukkottai', nameTa: 'புதுக்கோட்டை' },
  { code: 'TN-RMD', nameEn: 'Ramanathapuram', nameTa: 'இராமநாதபுரம்' },
  { code: 'TN-RPT', nameEn: 'Ranipet', nameTa: 'ராணிப்பேட்டை' },
  { code: 'TN-SLM', nameEn: 'Salem', nameTa: 'சேலம்' },
  { code: 'TN-SVG', nameEn: 'Sivaganga', nameTa: 'சிவகங்கை' },
  { code: 'TN-TSI', nameEn: 'Tenkasi', nameTa: 'தென்காசி' },
  { code: 'TN-TNJ', nameEn: 'Thanjavur', nameTa: 'தஞ்சாவூர்' },
  { code: 'TN-THN', nameEn: 'Theni', nameTa: 'தேனி' },
  { code: 'TN-TUT', nameEn: 'Thoothukudi', nameTa: 'தூத்துக்குடி' },
  { code: 'TN-TRY', nameEn: 'Tiruchirappalli', nameTa: 'திருச்சிராப்பள்ளி' },
  { code: 'TN-TVL', nameEn: 'Tirunelveli', nameTa: 'திருநெல்வேலி' },
  { code: 'TN-TPT', nameEn: 'Tirupathur', nameTa: 'திருப்பத்தூர்' },
  { code: 'TN-TPR', nameEn: 'Tiruppur', nameTa: 'திருப்பூர்' },
  { code: 'TN-TVR', nameEn: 'Tiruvallur', nameTa: 'திருவள்ளூர்' },
  { code: 'TN-TVM', nameEn: 'Tiruvannamalai', nameTa: 'திருவண்ணாமலை' },
  { code: 'TN-TVU', nameEn: 'Tiruvarur', nameTa: 'திருவாரூர்' },
  { code: 'TN-VLR', nameEn: 'Vellore', nameTa: 'வேலூர்' },
  { code: 'TN-VPM', nameEn: 'Viluppuram', nameTa: 'விழுப்புரம்' },
  { code: 'TN-VNR', nameEn: 'Virudhunagar', nameTa: 'விருதுநகர்' },
] as const;

export const TN_DISTRICT_CODES: ReadonlySet<string> = new Set(
  TN_DISTRICTS_REFERENCE.map((d) => d.code.toUpperCase()),
);

const TN_DISTRICT_BY_CODE = new Map<string, TnDistrictReference>(
  TN_DISTRICTS_REFERENCE.map((d) => [d.code.toUpperCase(), d]),
);

export function findTnDistrictByCode(code: string): TnDistrictReference | null {
  return TN_DISTRICT_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

export function isValidTnDistrictCode(code: string): boolean {
  return TN_DISTRICT_CODES.has(code.trim().toUpperCase());
}

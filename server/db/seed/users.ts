import { deterministicUuid } from './constants.ts';

export interface SeedDepartment {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  utilityId: string | null;
}

/**
 * Seeds institutional departments only — NEVER seeds hardcoded real admin users
 * or bypasses BOOTSTRAP_ADMIN_EMAILS environment policy.
 */
export const SEED_DEPARTMENTS: readonly SeedDepartment[] = [
  {
    id: deterministicUuid('department', 'CMWSSB-OPS'),
    code: 'CMWSSB-OPS',
    nameEn: 'CMWSSB Distribution & Loss Control (Synthetic)',
    nameTa: 'CMWSSB விநியோகம் மற்றும் இழப்புக் கட்டுப்பாடு (மாதிரி)',
    utilityId: deterministicUuid('utility', 'CMWSSB'),
  },
  {
    id: deterministicUuid('department', 'CCMC-WATER'),
    code: 'CCMC-WATER',
    nameEn: 'Coimbatore Corporation Water Supply Wing (Synthetic)',
    nameTa: 'கோயம்புத்தூர் மாநகராட்சி குடிநீர்ப் பிரிவு (மாதிரி)',
    utilityId: deterministicUuid('utility', 'CCMC'),
  },
  {
    id: deterministicUuid('department', 'MCMC-WATER'),
    code: 'MCMC-WATER',
    nameEn: 'Madurai Corporation Water Supply Wing (Synthetic)',
    nameTa: 'மதுரை மாநகராட்சி குடிநீர்ப் பிரிவு (மாதிரி)',
    utilityId: deterministicUuid('utility', 'MCMC'),
  },
  {
    id: deterministicUuid('department', 'TCMC-WATER'),
    code: 'TCMC-WATER',
    nameEn: 'Tiruchirappalli Corporation Water Supply Wing (Synthetic)',
    nameTa: 'திருச்சிராப்பள்ளி மாநகராட்சி குடிநீர்ப் பிரிவு (மாதிரி)',
    utilityId: deterministicUuid('utility', 'TCMC'),
  },
];

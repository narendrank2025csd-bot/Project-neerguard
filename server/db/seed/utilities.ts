import type { UtilityType } from '../../../shared/enums.ts';
import { deterministicUuid } from './constants.ts';

export interface SeedUtility {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  utilityType: UtilityType;
  bulkSourceNote: string;
}

/**
 * Models real institutional diversity across Tamil Nadu without claiming
 * synthetic records represent live utility infrastructure or telemetry.
 */
export const SEED_UTILITIES: readonly SeedUtility[] = [
  {
    id: deterministicUuid('utility', 'CMWSSB'),
    code: 'CMWSSB',
    nameEn: 'Chennai Metropolitan Water Supply & Sewerage Board (Synthetic Model)',
    nameTa: 'சென்னை பெருநகர குடிநீர் வழங்கல் மற்றும் கழிவுநீரகற்று வாரியம் (மாதிரி)',
    utilityType: 'METRO_BOARD',
    bulkSourceNote: 'Statutory metropolitan water & sewerage board model (Area → Depot → DMA).',
  },
  {
    id: deterministicUuid('utility', 'TWAD'),
    code: 'TWAD',
    nameEn: 'Tamil Nadu Water Supply and Drainage Board (Synthetic Bulk Context)',
    nameTa: 'தமிழ்நாடு குடிநீர் வடிகால் வாரியம் (மாதிரி மொத்த விநியோகம்)',
    utilityType: 'BULK_STATE_BOARD',
    bulkSourceNote: 'State bulk transmission & regional scheme interface for municipal corporations.',
  },
  {
    id: deterministicUuid('utility', 'CCMC'),
    code: 'CCMC',
    nameEn: 'Coimbatore City Municipal Corporation — Water Supply (Synthetic Model)',
    nameTa: 'கோயம்புத்தூர் மாநகராட்சி — குடிநீர் வழங்கல் (மாதிரி)',
    utilityType: 'MUNICIPAL_CORP',
    bulkSourceNote: 'Municipal corporation model with bulk Siruvani/Pilloor regional scheme context.',
  },
  {
    id: deterministicUuid('utility', 'MCMC'),
    code: 'MCMC',
    nameEn: 'Madurai City Municipal Corporation — Water Supply (Synthetic Model)',
    nameTa: 'மதுரை மாநகராட்சி — குடிநீர் வழங்கல் (மாதிரி)',
    utilityType: 'MUNICIPAL_CORP',
    bulkSourceNote: 'Municipal corporation model with bulk Vaigai regional scheme context.',
  },
  {
    id: deterministicUuid('utility', 'TCMC'),
    code: 'TCMC',
    nameEn: 'Tiruchirappalli City Municipal Corporation — Water Supply (Synthetic Model)',
    nameTa: 'திருச்சிராப்பள்ளி மாநகராட்சி — குடிநீர் வழங்கல் (மாதிரி)',
    utilityType: 'MUNICIPAL_CORP',
    bulkSourceNote: 'Municipal corporation model with bulk Cauvery collector-well context.',
  },
];

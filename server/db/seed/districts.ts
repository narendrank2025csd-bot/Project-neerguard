import { deterministicUuid } from './constants.ts';

export interface SeedDistrict {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  primaryUtilityId: string;
  bulkProviderUtilityId: string | null;
  centerLat: number;
  centerLng: number;
  populationEst: number;
}

export const SEED_DISTRICTS: readonly SeedDistrict[] = [
  {
    id: deterministicUuid('district', 'TN-CHE'),
    code: 'TN-CHE',
    nameEn: 'Chennai',
    nameTa: 'சென்னை',
    primaryUtilityId: deterministicUuid('utility', 'CMWSSB'),
    bulkProviderUtilityId: null,
    centerLat: 13.0827,
    centerLng: 80.2707,
    populationEst: 6727000,
  },
  {
    id: deterministicUuid('district', 'TN-CBE'),
    code: 'TN-CBE',
    nameEn: 'Coimbatore',
    nameTa: 'கோயம்புத்தூர்',
    primaryUtilityId: deterministicUuid('utility', 'CCMC'),
    bulkProviderUtilityId: deterministicUuid('utility', 'TWAD'),
    centerLat: 11.0168,
    centerLng: 76.9558,
    populationEst: 1601438,
  },
  {
    id: deterministicUuid('district', 'TN-MDU'),
    code: 'TN-MDU',
    nameEn: 'Madurai',
    nameTa: 'மதுரை',
    primaryUtilityId: deterministicUuid('utility', 'MCMC'),
    bulkProviderUtilityId: deterministicUuid('utility', 'TWAD'),
    centerLat: 9.9252,
    centerLng: 78.1198,
    populationEst: 1465625,
  },
  {
    id: deterministicUuid('district', 'TN-TRY'),
    code: 'TN-TRY',
    nameEn: 'Tiruchirappalli',
    nameTa: 'திருச்சிராப்பள்ளி',
    primaryUtilityId: deterministicUuid('utility', 'TCMC'),
    bulkProviderUtilityId: deterministicUuid('utility', 'TWAD'),
    centerLat: 10.7905,
    centerLng: 78.7047,
    populationEst: 1022518,
  },
];

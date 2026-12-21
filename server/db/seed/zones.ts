import { deterministicUuid } from './constants.ts';

export interface SeedZone {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  districtId: string;
  adminUnitId: string;
  areaSqkm: string;
  estimatedConnections: number;
  meteredConnections: number;
  unmeteredConnections: number;
  estimatedPopulation: number;
  targetSupplyMld: string;
  centerLat: number;
  centerLng: number;
  boundaryGeojson: Record<string, unknown>;
}

function makeSquarePolygon(lat: number, lng: number, halfSpan = 0.008): Record<string, unknown> {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [lng - halfSpan, lat - halfSpan],
        [lng + halfSpan, lat - halfSpan],
        [lng + halfSpan, lat + halfSpan],
        [lng - halfSpan, lat + halfSpan],
        [lng - halfSpan, lat - halfSpan],
      ],
    ],
  };
}

function makeZone(params: {
  code: string;
  districtCode: string;
  adminUnitCode: string;
  nameEn: string;
  nameTa: string;
  areaSqkm: string;
  estimatedConnections: number;
  meteredConnections: number;
  estimatedPopulation: number;
  targetSupplyMld: string;
  centerLat: number;
  centerLng: number;
}): SeedZone {
  return {
    id: deterministicUuid('zone', params.code),
    code: params.code,
    nameEn: params.nameEn,
    nameTa: params.nameTa,
    districtId: deterministicUuid('district', params.districtCode),
    adminUnitId: deterministicUuid('admin_unit', `${params.districtCode}:${params.adminUnitCode}`),
    areaSqkm: params.areaSqkm,
    estimatedConnections: params.estimatedConnections,
    meteredConnections: params.meteredConnections,
    unmeteredConnections: params.estimatedConnections - params.meteredConnections,
    estimatedPopulation: params.estimatedPopulation,
    targetSupplyMld: params.targetSupplyMld,
    centerLat: params.centerLat,
    centerLng: params.centerLng,
    boundaryGeojson: makeSquarePolygon(params.centerLat, params.centerLng),
  };
}

export const SEED_ZONES: readonly SeedZone[] = [
  makeZone({
    code: 'DMA-CHE-01',
    districtCode: 'TN-CHE',
    adminUnitCode: 'DEPOT-55',
    nameEn: 'Royapuram North Schematic DMA (Synthetic)',
    nameTa: 'ராயபுரம் வடக்கு மாதிரி DMA',
    areaSqkm: '2.400',
    estimatedConnections: 6400,
    meteredConnections: 5200,
    estimatedPopulation: 34500,
    targetSupplyMld: '5.200',
    centerLat: 13.1143,
    centerLng: 80.2942,
  }),
  makeZone({
    code: 'DMA-CHE-02',
    districtCode: 'TN-CHE',
    adminUnitCode: 'DEPOT-117',
    nameEn: 'Teynampet West Schematic DMA (Synthetic)',
    nameTa: 'தேனாம்பேட்டை மேற்கு மாதிரி DMA',
    areaSqkm: '1.950',
    estimatedConnections: 5100,
    meteredConnections: 4650,
    estimatedPopulation: 27800,
    targetSupplyMld: '4.100',
    centerLat: 13.0405,
    centerLng: 80.2465,
  }),
  makeZone({
    code: 'DMA-CBE-01',
    districtCode: 'TN-CBE',
    adminUnitCode: 'WARD-62',
    nameEn: 'RS Puram Schematic DMA (Synthetic)',
    nameTa: 'ஆர்.எஸ்.புரம் மாதிரி DMA',
    areaSqkm: '2.150',
    estimatedConnections: 4300,
    meteredConnections: 3700,
    estimatedPopulation: 21500,
    targetSupplyMld: '3.200',
    centerLat: 11.0082,
    centerLng: 76.9512,
  }),
  makeZone({
    code: 'DMA-MDU-01',
    districtCode: 'TN-MDU',
    adminUnitCode: 'DIV-24',
    nameEn: 'KK Nagar Schematic DMA (Synthetic)',
    nameTa: 'கே.கே.நகர் மாதிரி DMA',
    areaSqkm: '2.800',
    estimatedConnections: 4900,
    meteredConnections: 3100,
    estimatedPopulation: 24900,
    targetSupplyMld: '3.600',
    centerLat: 9.9325,
    centerLng: 78.1462,
  }),
  makeZone({
    code: 'DMA-TRY-01',
    districtCode: 'TN-TRY',
    adminUnitCode: 'WARD-04',
    nameEn: 'Srirangam Schematic DMA (Synthetic)',
    nameTa: 'ஸ்ரீரங்கம் மாதிரி DMA',
    areaSqkm: '2.600',
    estimatedConnections: 4100,
    meteredConnections: 3250,
    estimatedPopulation: 20400,
    targetSupplyMld: '2.950',
    centerLat: 10.8624,
    centerLng: 78.6869,
  }),
];

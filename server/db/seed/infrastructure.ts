import { deterministicUuid } from './constants.ts';
import { SEED_ZONES } from './zones.ts';

export interface SeedPipeline {
  id: string;
  segmentCode: string;
  zoneId: string;
  nameEn: string;
  nameTa: string;
  material: 'DI' | 'CI' | 'HDPE' | 'PVC' | 'AC' | 'MS' | 'PSC';
  diameterMm: number;
  lengthM: string;
  installedYear: number;
  nominalPressureBar: string;
  conditionScore: string;
  geometryGeojson: Record<string, unknown>;
}

export interface SeedAsset {
  id: string;
  assetCode: string;
  zoneId: string;
  assetType:
    | 'OVERHEAD_TANK'
    | 'UNDERGROUND_SUMP'
    | 'PUMPING_STATION'
    | 'CONTROL_VALVE'
    | 'AIR_VALVE'
    | 'TREATMENT_PLANT'
    | 'BOOSTER_STATION';
  nameEn: string;
  nameTa: string;
  capacityKl: string | null;
  commissionedYear: number;
  lat: number;
  lng: number;
}

const PIPE_PROFILES: readonly {
  suffix: string;
  material: SeedPipeline['material'];
  diameterMm: number;
  lengthM: string;
  installedYear: number;
  nominalPressureBar: string;
  conditionScore: string;
}[] = [
  { suffix: 'MAIN', material: 'DI', diameterMm: 300, lengthM: '1450.00', installedYear: 2012, nominalPressureBar: '2.80', conditionScore: '78.50' },
  { suffix: 'DIST-A', material: 'CI', diameterMm: 200, lengthM: '980.00', installedYear: 1994, nominalPressureBar: '2.10', conditionScore: '52.00' },
  { suffix: 'DIST-B', material: 'HDPE', diameterMm: 150, lengthM: '760.00', installedYear: 2020, nominalPressureBar: '2.40', conditionScore: '91.00' },
];

export const SEED_PIPELINES: readonly SeedPipeline[] = SEED_ZONES.flatMap((zone) =>
  PIPE_PROFILES.map((profile, idx) => {
    const code = `PIPE-${zone.code}-${profile.suffix}`;
    const offset = (idx - 1) * 0.003;
    return {
      id: deterministicUuid('pipeline', code),
      segmentCode: code,
      zoneId: zone.id,
      nameEn: `${zone.code} ${profile.suffix} Segment (Synthetic)`,
      nameTa: `${zone.code} ${profile.suffix} குழாய் பிரிவு (மாதிரி)`,
      material: profile.material,
      diameterMm: profile.diameterMm,
      lengthM: profile.lengthM,
      installedYear: profile.installedYear,
      nominalPressureBar: profile.nominalPressureBar,
      conditionScore: profile.conditionScore,
      geometryGeojson: {
        type: 'LineString',
        coordinates: [
          [zone.centerLng - 0.005, zone.centerLat + offset],
          [zone.centerLng + 0.005, zone.centerLat + offset + 0.001],
        ],
      },
    };
  }),
);

export const SEED_ASSETS: readonly SeedAsset[] = SEED_ZONES.flatMap((zone) => [
  {
    id: deterministicUuid('asset', `OHT-${zone.code}`),
    assetCode: `OHT-${zone.code}`,
    zoneId: zone.id,
    assetType: 'OVERHEAD_TANK',
    nameEn: `${zone.code} Overhead Tank (Synthetic)`,
    nameTa: `${zone.code} மேல்நிலை நீர்த்தேக்கத் தொட்டி (மாதிரி)`,
    capacityKl: '1500.00',
    commissionedYear: 2008,
    lat: zone.centerLat + 0.002,
    lng: zone.centerLng - 0.002,
  },
  {
    id: deterministicUuid('asset', `CV-${zone.code}`),
    assetCode: `CV-${zone.code}`,
    zoneId: zone.id,
    assetType: 'CONTROL_VALVE',
    nameEn: `${zone.code} Inlet Control Valve (Synthetic)`,
    nameTa: `${zone.code} நுழைவு கட்டுப்பாட்டு வால்வு (மாதிரி)`,
    capacityKl: null,
    commissionedYear: 2016,
    lat: zone.centerLat - 0.001,
    lng: zone.centerLng - 0.004,
  },
]);

import type { AdminUnitType } from '../../../shared/enums.ts';
import { buildHierarchyPath } from '../utils/hierarchy.ts';
import { deterministicUuid } from './constants.ts';

export interface SeedAdminUnit {
  id: string;
  districtId: string;
  utilityId: string;
  parentId: string | null;
  unitType: AdminUnitType;
  code: string;
  nameEn: string;
  nameTa: string;
  hierarchyPath: string;
  depth: number;
}

function makeUnit(params: {
  districtCode: string;
  utilityCode: string;
  parent: SeedAdminUnit | null;
  unitType: AdminUnitType;
  code: string;
  nameEn: string;
  nameTa: string;
}): SeedAdminUnit {
  const depth = params.parent ? params.parent.depth + 1 : 0;
  return {
    id: deterministicUuid('admin_unit', `${params.districtCode}:${params.code}`),
    districtId: deterministicUuid('district', params.districtCode),
    utilityId: deterministicUuid('utility', params.utilityCode),
    parentId: params.parent?.id ?? null,
    unitType: params.unitType,
    code: params.code,
    nameEn: params.nameEn,
    nameTa: params.nameTa,
    hierarchyPath: buildHierarchyPath(params.parent?.hierarchyPath ?? null, params.code),
    depth,
  };
}

// Chennai: Board -> Area -> Depot (CMWSSB statutory structure)
const cheBoard = makeUnit({ districtCode: 'TN-CHE', utilityCode: 'CMWSSB', parent: null, unitType: 'BOARD', code: 'CMWSSB-HQ', nameEn: 'CMWSSB Metropolitan Board', nameTa: 'CMWSSB பெருநகர வாரியம்' });
const cheArea5 = makeUnit({ districtCode: 'TN-CHE', utilityCode: 'CMWSSB', parent: cheBoard, unitType: 'AREA', code: 'AREA-05', nameEn: 'Area V — Royapuram (Synthetic)', nameTa: 'பகுதி V — ராயபுரம் (மாதிரி)' });
const cheArea9 = makeUnit({ districtCode: 'TN-CHE', utilityCode: 'CMWSSB', parent: cheBoard, unitType: 'AREA', code: 'AREA-09', nameEn: 'Area IX — Teynampet (Synthetic)', nameTa: 'பகுதி IX — தேனாம்பேட்டை (மாதிரி)' });
const cheDepot55 = makeUnit({ districtCode: 'TN-CHE', utilityCode: 'CMWSSB', parent: cheArea5, unitType: 'DEPOT', code: 'DEPOT-55', nameEn: 'Depot 55 (Synthetic)', nameTa: 'பணிமனை 55 (மாதிரி)' });
const cheDepot117 = makeUnit({ districtCode: 'TN-CHE', utilityCode: 'CMWSSB', parent: cheArea9, unitType: 'DEPOT', code: 'DEPOT-117', nameEn: 'Depot 117 (Synthetic)', nameTa: 'பணிமனை 117 (மாதிரி)' });

// Coimbatore: Corporation -> Zone -> Ward
const cbeCorp = makeUnit({ districtCode: 'TN-CBE', utilityCode: 'CCMC', parent: null, unitType: 'CORPORATION', code: 'CCMC-HQ', nameEn: 'Coimbatore Municipal Corporation', nameTa: 'கோயம்புத்தூர் மாநகராட்சி' });
const cbeCentral = makeUnit({ districtCode: 'TN-CBE', utilityCode: 'CCMC', parent: cbeCorp, unitType: 'ZONE', code: 'ZONE-CENTRAL', nameEn: 'Central Zone (Synthetic)', nameTa: 'மத்திய மண்டலம் (மாதிரி)' });
const cbeWard62 = makeUnit({ districtCode: 'TN-CBE', utilityCode: 'CCMC', parent: cbeCentral, unitType: 'WARD', code: 'WARD-62', nameEn: 'Ward 62 — RS Puram East (Synthetic)', nameTa: 'வார்டு 62 — ஆர்.எஸ்.புரம் கிழக்கு (மாதிரி)' });

// Madurai: Corporation -> Zone -> Division
const mduCorp = makeUnit({ districtCode: 'TN-MDU', utilityCode: 'MCMC', parent: null, unitType: 'CORPORATION', code: 'MCMC-HQ', nameEn: 'Madurai Municipal Corporation', nameTa: 'மதுரை மாநகராட்சி' });
const mduNorth = makeUnit({ districtCode: 'TN-MDU', utilityCode: 'MCMC', parent: mduCorp, unitType: 'ZONE', code: 'ZONE-NORTH', nameEn: 'North Zone (Synthetic)', nameTa: 'வடக்கு மண்டலம் (மாதிரி)' });
const mduDiv24 = makeUnit({ districtCode: 'TN-MDU', utilityCode: 'MCMC', parent: mduNorth, unitType: 'DIVISION', code: 'DIV-24', nameEn: 'Division 24 — KK Nagar (Synthetic)', nameTa: 'கோட்டம் 24 — கே.கே.நகர் (மாதிரி)' });

// Tiruchirappalli: Corporation -> Zone -> Ward
const tryCorp = makeUnit({ districtCode: 'TN-TRY', utilityCode: 'TCMC', parent: null, unitType: 'CORPORATION', code: 'TCMC-HQ', nameEn: 'Tiruchirappalli Municipal Corporation', nameTa: 'திருச்சிராப்பள்ளி மாநகராட்சி' });
const trySrirangam = makeUnit({ districtCode: 'TN-TRY', utilityCode: 'TCMC', parent: tryCorp, unitType: 'ZONE', code: 'ZONE-SRIRANGAM', nameEn: 'Srirangam Zone (Synthetic)', nameTa: 'ஸ்ரீரங்கம் மண்டலம் (மாதிரி)' });
const tryWard04 = makeUnit({ districtCode: 'TN-TRY', utilityCode: 'TCMC', parent: trySrirangam, unitType: 'WARD', code: 'WARD-04', nameEn: 'Ward 04 — Collector Well Sector (Synthetic)', nameTa: 'வார்டு 04 — ஆற்று நீர் சேகரிப்புப் பகுதி (மாதிரி)' });

export const SEED_ADMIN_UNITS: readonly SeedAdminUnit[] = [
  cheBoard,
  cheArea5,
  cheArea9,
  cheDepot55,
  cheDepot117,
  cbeCorp,
  cbeCentral,
  cbeWard62,
  mduCorp,
  mduNorth,
  mduDiv24,
  tryCorp,
  trySrirangam,
  tryWard04,
];

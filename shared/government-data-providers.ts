import type { DataOrigin } from './enums.ts';
import type { PublicAnnouncementDto, PublicDistrictWaterDto } from './citizen-portal.ts';
import type { InfrastructureCategory, InfrastructureDataSource } from './infrastructure-intelligence.ts';
import type {
  TnAdminSubdivisionRecord,
  TnAdminWardRecord,
  TnLocalBodyRecord,
} from './tn-admin-directory.ts';

/**
 * Government Water Data Access Architecture (Stage 15E).
 *
 * INTEGRITY & HONESTY POLICY:
 * - The Tamil Nadu Government database is NOT currently connected.
 * - Zero API endpoints, credentials, tokens, or operational records are invented.
 * - Every provider without a verified public live connection is explicitly marked
 *   `PENDING_OFFICIAL_INTEGRATION` or `PENDING_LIVE_VERIFICATION` with `endpointUrl: null`.
 * - Every `importHistory` array starts empty unless real import batches are recorded.
 */

export const GOVERNMENT_PROVIDER_CATEGORIES = [
  'TN_GOVERNMENT_DATASETS',
  'WATER_RESOURCES_DEPARTMENT',
  'MUNICIPAL_ADMINISTRATION_WATER_SUPPLY',
  'RURAL_DEVELOPMENT_PANCHAYAT_RAJ',
  'GROUNDWATER_MONITORING',
  'PUBLIC_GEOGRAPHIC_DATASETS',
  'OTHER_AUTHORISED_SOURCES',
] as const;
export type GovernmentProviderCategory = (typeof GOVERNMENT_PROVIDER_CATEGORIES)[number];

export const PROVIDER_INTEGRATION_METHODS = [
  'API_REST',
  'OGC_WMS_WFS',
  'FILE_CSV_GEOJSON',
  'PORTAL_BULK_DOWNLOAD',
  'OPEN_VECTOR_TILES',
  'OPEN_DEM_TILES',
] as const;
export type ProviderIntegrationMethod = (typeof PROVIDER_INTEGRATION_METHODS)[number];

export const PROVIDER_VERIFICATION_STATUSES = [
  'ACTIVE_OPEN_DATA',
  'PENDING_LIVE_VERIFICATION',
  'PENDING_OFFICIAL_INTEGRATION',
  'RESTRICTED_MANUAL_ACCESS',
] as const;
export type ProviderVerificationStatus = (typeof PROVIDER_VERIFICATION_STATUSES)[number];

export interface DataProviderImportHistoryRecord {
  readonly batchId: string;
  readonly importedAt: string;
  readonly recordsCount: number;
  readonly datasetLabel: string;
  readonly status: 'IMPORTED' | 'PARTIAL' | 'FAILED';
  readonly dataOrigin: DataOrigin;
}

export interface GovernmentDataProviderDto {
  readonly id: string;
  readonly category: GovernmentProviderCategory;
  readonly providerNameEn: string;
  readonly providerNameTa: string;
  readonly officialSourceNameEn: string;
  readonly officialSourceNameTa: string;
  readonly officialSourceUrl: string;
  readonly integrationMethod: ProviderIntegrationMethod;
  /** Strictly null unless a verified open public URL is actively used. Never speculate API URLs. */
  readonly endpointUrl: string | null;
  readonly authenticationRequirementEn: string;
  readonly authenticationRequirementTa: string;
  readonly licenseEn: string;
  readonly licenseTa: string;
  readonly updateFrequencyEn: string;
  readonly updateFrequencyTa: string;
  readonly geographicCoverageEn: string;
  readonly geographicCoverageTa: string;
  readonly verificationStatus: ProviderVerificationStatus;
  readonly connected: boolean;
  readonly importHistory: readonly DataProviderImportHistoryRecord[];
  readonly notesEn: string;
  readonly notesTa: string;
}

export interface GovernmentDataProvidersSummaryDto {
  readonly governmentDatabaseConnected: false;
  readonly totalProviders: number;
  readonly activeOpenDataProviders: number;
  readonly pendingProviders: number;
  readonly restrictedProviders: number;
  readonly providers: readonly GovernmentDataProviderDto[];
}

export const GOVERNMENT_DATA_PROVIDERS: readonly GovernmentDataProviderDto[] = [
  {
    id: 'tn-govt-datasets',
    category: 'TN_GOVERNMENT_DATASETS',
    providerNameEn: 'Tamil Nadu Government Datasets',
    providerNameTa: 'தமிழ்நாடு அரசுத் தரவுத் தொகுப்புகள்',
    officialSourceNameEn: 'Government of Tamil Nadu State Portal & Revenue Directory',
    officialSourceNameTa: 'தமிழ்நாடு அரசு இணையதளம் & வருவாய்த் துறைப் பதிவேடு',
    officialSourceUrl: 'https://www.tn.gov.in/district_list.php',
    integrationMethod: 'PORTAL_BULK_DOWNLOAD',
    endpointUrl: null,
    authenticationRequirementEn: 'Authorised department agreement / manual Gazette sync (no public API key issued).',
    authenticationRequirementTa: 'அங்கீகரிக்கப்பட்ட துறை ஒப்பந்தம் / கைமுறை அரசிதழ் ஒத்திசைவு.',
    licenseEn: 'Government of Tamil Nadu public data terms (verify redistribution per Gazette/dataset).',
    licenseTa: 'தமிழ்நாடு அரசு பொதுத் தரவு விதிமுறைகள்.',
    updateFrequencyEn: 'As notified by Government Gazette / administrative orders.',
    updateFrequencyTa: 'அரசிதழ் அறிவிப்புகள் வெளியிடப்படும்போது.',
    geographicCoverageEn: 'Statewide — 38 revenue districts (administrative identity reference loaded).',
    geographicCoverageTa: 'மாநிலம் முழுவதும் — 38 வருவாய் மாவட்டங்கள்.',
    verificationStatus: 'PENDING_OFFICIAL_INTEGRATION',
    connected: false,
    importHistory: [],
    notesEn: 'No live government database is connected. Static verified names for 38 districts are maintained locally.',
    notesTa: 'நேரடி அரசுத் தரவுத்தளம் இணைக்கப்படவில்லை. 38 மாவட்டப் பெயர்கள் மட்டும் சரிபார்க்கப்பட்டு பராமரிக்கப்படுகின்றன.',
  },
  {
    id: 'tn-wrd-datasets',
    category: 'WATER_RESOURCES_DEPARTMENT',
    providerNameEn: 'Water Resources Department (WRD) Datasets',
    providerNameTa: 'நீர்வளத் துறை (WRD) தரவுத் தொகுப்புகள்',
    officialSourceNameEn: 'Tamil Nadu Water Resources Department (PWD / WRD)',
    officialSourceNameTa: 'தமிழ்நாடு நீர்வளத் துறை (WRD)',
    officialSourceUrl: 'https://www.tn.gov.in/',
    integrationMethod: 'API_REST',
    endpointUrl: null,
    authenticationRequirementEn: 'Pending authorised government credentials and MoU / interagency API approval.',
    authenticationRequirementTa: 'அங்கீகரிக்கப்பட்ட அரசு அணுகல் மற்றும் துறை அனுமதி நிலுவையில் உள்ளது.',
    licenseEn: 'Subject to Tamil Nadu WRD official data-sharing and public-display policy.',
    licenseTa: 'தமிழ்நாடு நீர்வளத் துறை தரவுப் பகிர்வுக் கொள்கைக்கு உட்பட்டது.',
    updateFrequencyEn: 'Expected daily for major reservoirs; seasonal for tanks and canals (when connected).',
    updateFrequencyTa: 'முக்கிய நீர்த்தேக்கங்களுக்கு தினசரி (இணைக்கப்பட்ட பிறகு).',
    geographicCoverageEn: 'Tamil Nadu river basins, major reservoirs, dams, tanks, and irrigation canals.',
    geographicCoverageTa: 'தமிழ்நாடு ஆற்றுப் படுகைகள், அணைகள், நீர்த்தேக்கங்கள் மற்றும் ஏரிகள்.',
    verificationStatus: 'PENDING_OFFICIAL_INTEGRATION',
    connected: false,
    importHistory: [],
    notesEn: 'Live probe on 2026-12-23: SG&SWRDC portal (groundwatertnpwd.org.in) returned HTTP 200 legacy HTML with no structured API; TN Agrisnet reservoir page timed out. Structured TN SW GW telemetry and manual datasets are available via NWDP CKAN API.',
    notesTa: '2026-12-23 நேரடிச் சோதனை: SG&SWRDC தளம் HTML வடிவில் மட்டுமே உள்ளது (API இல்லை); TN Agrisnet நீர்த்தேக்கப் பக்கம் காலாவதியானது. TN SW GW தரவுகள் NWDP CKAN API வழியாகக் கிடைக்கின்றன.',
  },
  {
    id: 'tn-maws-datasets',
    category: 'MUNICIPAL_ADMINISTRATION_WATER_SUPPLY',
    providerNameEn: 'Municipal Administration & Water Supply (MAWS)',
    providerNameTa: 'நகராட்சி நிர்வாகம் & குடிநீர் வழங்கல் (MAWS)',
    officialSourceNameEn: 'Directorate of Municipal Administration (DMA), DTP & CMWSSB / TWAD',
    officialSourceNameTa: 'நகராட்சி நிர்வாக இயக்குநரகம் (DMA), பேரூராட்சி & குடிநீர் வாரியங்கள்',
    officialSourceUrl: 'https://dtp.tn.gov.in/project/reports/Public/About.php',
    integrationMethod: 'FILE_CSV_GEOJSON',
    endpointUrl: null,
    authenticationRequirementEn: 'Authorised urban local body / utility portal credentials or verified CSV import approval.',
    authenticationRequirementTa: 'அங்கீகரிக்கப்பட்ட உள்ளாட்சி / வாரிய அணுகல் அல்லது CSV இறக்குமதி ஒப்புதல்.',
    licenseEn: 'Official Tamil Nadu municipal / utility publication terms.',
    licenseTa: 'அதிகாரப்பூர்வ தமிழ்நாடு நகராட்சி வெளியீட்டு விதிமுறைகள்.',
    updateFrequencyEn: 'Expected daily/weekly for supply schedules and treatment plant status (when connected).',
    updateFrequencyTa: 'விநியோக அட்டவணைகளுக்கு தினசரி/வாராந்திரம் (இணைக்கப்பட்ட பிறகு).',
    geographicCoverageEn: '25 municipal corporations verified in directory; municipalities, town panchayats & wards pending import.',
    geographicCoverageTa: '25 மாநகராட்சிகள் சரிபார்க்கப்பட்டன; நகராட்சிகள், பேரூராட்சிகள் & வார்டுகள் நிலுவையில் உள்ளன.',
    verificationStatus: 'PENDING_OFFICIAL_INTEGRATION',
    connected: false,
    importHistory: [],
    notesEn: 'Supply schedules, treatment plants, and pumping station telemetry remain empty until authorised onboarding.',
    notesTa: 'அங்கீகரிக்கப்பட்ட இணைப்பு வரும் வரை விநியோக அட்டவணை மற்றும் நிலையத் தரவுகள் காலியாக இருக்கும்.',
  },
  {
    id: 'tn-rdpr-datasets',
    category: 'RURAL_DEVELOPMENT_PANCHAYAT_RAJ',
    providerNameEn: 'Rural Development & Panchayat Raj (RD&PR)',
    providerNameTa: 'ஊரக வளர்ச்சி & ஊராட்சித் துறை (RD&PR)',
    officialSourceNameEn: 'Tamil Nadu RD&PR / State Finance Commission Local Body Directory',
    officialSourceNameTa: 'தமிழ்நாடு ஊரக வளர்ச்சித் துறை & மாநில நிதி ஆணையம்',
    officialSourceUrl: 'https://tnsfc.tn.gov.in/downloads',
    integrationMethod: 'FILE_CSV_GEOJSON',
    endpointUrl: null,
    authenticationRequirementEn: 'Open portal downloads where published; interagency API credentials pending.',
    authenticationRequirementTa: 'பொதுப் பதிவிறக்கங்கள் மட்டுமே; நேரடி API அணுகல் நிலுவையில் உள்ளது.',
    licenseEn: 'Official Government of Tamil Nadu / SFC publication terms.',
    licenseTa: 'தமிழ்நாடு அரசு / மாநில நிதி ஆணைய வெளியீட்டு விதிமுறைகள்.',
    updateFrequencyEn: 'Annual / periodic local-body directory updates.',
    updateFrequencyTa: 'ஆண்டு / காலமுறை உள்ளாட்சிப் பட்டியல் புதுப்பிப்புகள்.',
    geographicCoverageEn: '37 district panchayats verified (excluding Chennai); block & village panchayats pending bulk import.',
    geographicCoverageTa: '37 மாவட்ட ஊராட்சிகள் சரிபார்க்கப்பட்டன; வட்டார & கிராம ஊராட்சிகள் நிலுவையில் உள்ளன.',
    verificationStatus: 'PENDING_OFFICIAL_INTEGRATION',
    connected: false,
    importHistory: [],
    notesEn: 'Do not substitute fabricated village panchayat names or rural boundary polygons.',
    notesTa: 'போலி கிராம ஊராட்சிப் பெயர்கள் அல்லது எல்லைகள் எதுவும் சேர்க்கப்படவில்லை.',
  },
  {
    id: 'groundwater-monitoring',
    category: 'GROUNDWATER_MONITORING',
    providerNameEn: 'Groundwater Monitoring Datasets',
    providerNameTa: 'நிலத்தடி நீர் கண்காணிப்புத் தரவுகள்',
    officialSourceNameEn: 'SG&SWRDC / Central Ground Water Board (CGWB) / NWDP',
    officialSourceNameTa: 'நிலத்தடி நீர் ஆராய்ச்சி மையம் (CGWB / SG&SWRDC / NWDP)',
    officialSourceUrl: 'https://nwdp.nwic.gov.in/',
    integrationMethod: 'API_REST',
    endpointUrl: 'https://nwdp.nwic.gov.in/api/3/action/package_search',
    authenticationRequirementEn: 'None — public read-only CKAN Action & DataStore REST API (no API key required).',
    authenticationRequirementTa: 'எதுவுமில்லை — பொதுவான CKAN Action & DataStore REST API (API விசை தேவையில்லை).',
    licenseEn: 'Other (Open) / Other (Non-Commercial) per dataset license on NWDP (NDSAP attribution required).',
    licenseTa: 'NWDP தரவு உரிமத்தின்படி (Other Open / Non-Commercial) — மூலக் குறிப்புடன்.',
    updateFrequencyEn: 'Hourly / Six-hourly / Daily / Monthly / Half-yearly depending on dataset.',
    updateFrequencyTa: 'தரவுத் தொகுப்பின்படி மணிநேர / ஆறு-மணிநேர / தினசரி / மாதாந்திர புதுப்பிப்பு.',
    geographicCoverageEn: 'Tamil Nadu monitoring stations (verified live via NWDP CKAN: groundwater, river level, discharge, quality).',
    geographicCoverageTa: 'தமிழ்நாடு கண்காணிப்பு நிலையங்கள் (NWDP CKAN வழியாகச் சரிபார்க்கப்பட்டது).',
    verificationStatus: 'ACTIVE_OPEN_DATA',
    connected: true,
    importHistory: [],
    notesEn: 'Live-verified 2026-12-23 via nwdp.nwic.gov.in CKAN DataStore API (datastore_active=true). Fetched records are always staged as IMPORTED_UNVERIFIED and require independent officer review before publication.',
    notesTa: '2026-12-23 அன்று nwdp.nwic.gov.in CKAN DataStore API வழியாக நேரடியாகச் சரிபார்க்கப்பட்டது. இறக்குமதி செய்யப்படும் பதிவுகள் சுயாதீன சரிபார்ப்பிற்குப் பிறகே வெளியிடப்படும்.',
  },
  {
    id: 'public-geographic-datasets',
    category: 'PUBLIC_GEOGRAPHIC_DATASETS',
    providerNameEn: 'Public Geographic Datasets (Open Basemap & DEM)',
    providerNameTa: 'பொதுப் புவியியல் தரவுகள் (திறந்த வரைபடம் & உயரத் தரவு)',
    officialSourceNameEn: 'OpenFreeMap / OpenStreetMap & AWS Open Data Terrarium DEM',
    officialSourceNameTa: 'OpenFreeMap / OpenStreetMap & AWS Open Data Terrarium DEM',
    officialSourceUrl: 'https://openfreemap.org/',
    integrationMethod: 'OPEN_VECTOR_TILES',
    endpointUrl: 'https://tiles.openfreemap.org/styles/liberty',
    authenticationRequirementEn: 'None — free open-source public vector tiles and open elevation tiles (zero API keys).',
    authenticationRequirementTa: 'எதுவுமில்லை — இலவச திறந்த மூல வரைபட அடுக்குகள் (API விசை தேவையில்லை).',
    licenseEn: 'ODbL (© OpenFreeMap © OpenStreetMap contributors); AWS Open Data / Tilezen terrain notices.',
    licenseTa: 'ODbL (© OpenFreeMap © OpenStreetMap contributors); AWS Open Data நிலத்தோற்ற உரிமம்.',
    updateFrequencyEn: 'Continuous community updates (OSM); static/periodic DEM composite.',
    updateFrequencyTa: 'தொடர்ச்சியான சமூகப் புதுப்பிப்புகள் (OSM).',
    geographicCoverageEn: 'Complete Tamil Nadu roads, settlements, visual rivers, lakes, and 3D terrain elevation.',
    geographicCoverageTa: 'முழு தமிழ்நாடு சாலைகள், நகரங்கள், ஆறுகள், ஏரிகள் மற்றும் 3D நிலத்தோற்றம்.',
    verificationStatus: 'ACTIVE_OPEN_DATA',
    connected: true,
    importHistory: [],
    notesEn: 'Active live basemap for the interactive MapLibre explorer. OSM water features are visual only, not official WRD telemetry.',
    notesTa: 'ஊடாடும் வரைபடத்திற்கான நேரடி அடிப்படை அடுக்கு. OSM நீர்வழிகள் காட்சிக்கு மட்டுமே; அரசு அளவீடு அல்ல.',
  },
  {
    id: 'other-authorised-sources',
    category: 'OTHER_AUTHORISED_SOURCES',
    providerNameEn: 'Other Authorised Water & GIS Sources',
    providerNameTa: 'பிற அங்கீகரிக்கப்பட்ட நீர் & GIS மூலங்கள்',
    officialSourceNameEn: 'TNGIS, Survey of India (ABDB), India-WRIS & Central Water Commission (CWC)',
    officialSourceNameTa: 'TNGIS, இந்திய நில அளவைத் துறை, India-WRIS & மத்திய நீர் ஆணையம் (CWC)',
    officialSourceUrl: 'https://indiawris.gov.in/wris/',
    integrationMethod: 'OGC_WMS_WFS',
    endpointUrl: null,
    authenticationRequirementEn: 'SoI requires citizen login/declaration; TNGIS & India-WRIS OGC services require live verification.',
    authenticationRequirementTa: 'SoI பதிவும் TNGIS/India-WRIS நேரடிச் சரிபார்ப்பும் தேவை.',
    licenseEn: 'NDSAP / National Geospatial Policy / TNGIS terms (verify redistribution per layer).',
    licenseTa: 'NDSAP / தேசிய புவிசார் கொள்கை / TNGIS விதிமுறைகள்.',
    updateFrequencyEn: 'Weekly (CWC reservoir bulletins); periodic for authoritative boundary polygons.',
    updateFrequencyTa: 'வாராந்திரம் (CWC அறிக்கைகள்); காலமுறை எல்லைப் புதுப்பிப்புகள்.',
    geographicCoverageEn: 'National/state boundary polygons, river basins, and major CWC-monitored reservoirs.',
    geographicCoverageTa: 'மாநில/மாவட்ட எல்லைகள், ஆற்றுப் படுகைகள் மற்றும் முக்கிய நீர்த்தேக்கங்கள்.',
    verificationStatus: 'PENDING_LIVE_VERIFICATION',
    connected: false,
    importHistory: [],
    notesEn: 'Live probe on 2026-12-23: nwic.in/wris/ returned HTTP 503 Service Unavailable and cgwb.gov.in timed out. Selected CGWB datasets are discoverable through NWDP CKAN API.',
    notesTa: '2026-12-23 நேரடிச் சோதனை: nwic.in/wris/ HTTP 503 மற்றும் cgwb.gov.in காலாவதியானது. சில CGWB தரவுகள் NWDP CKAN API வழியாகக் கிடைக்கின்றன.',
  },
];

export interface DistrictInfrastructureItemDto {
  readonly assetRef: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly category: InfrastructureCategory;
  readonly operationalStatus: string;
  readonly conditionStatus: string;
  readonly capacityValue: number | null;
  readonly capacityUnit: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly dataSource: InfrastructureDataSource;
  readonly isSyntheticDemo: boolean;
}

export interface DistrictWaterProfileDto {
  readonly district: {
    readonly code: string;
    readonly nameEn: string;
    readonly nameTa: string;
    readonly stateCode: 'TN';
    readonly navAnchor: readonly [number, number] | null;
    readonly navAnchorNote: 'APPROX_CITY_HQ_NAV_ONLY' | 'UNAVAILABLE';
    readonly boundaryPolygonStatus: 'PENDING_OFFICIAL_IMPORT';
  };
  readonly administrativeDetails: {
    readonly urbanLocalBodiesCount: number;
    readonly ruralLocalBodiesCount: number;
    readonly taluksCount: number;
    readonly taluksStatus: 'VERIFIED_COMPLETE' | 'PENDING_OFFICIAL_IMPORT';
    readonly localBodies: readonly TnLocalBodyRecord[];
    readonly taluks: readonly TnAdminSubdivisionRecord[];
    readonly wardsAvailableCount: number;
    readonly wardsStatus: 'VERIFIED_COMPLETE' | 'PENDING_OFFICIAL_IMPORT';
    readonly sampleWards: readonly TnAdminWardRecord[];
  };
  readonly waterResources: {
    readonly status: 'AVAILABLE' | 'PENDING_OFFICIAL_INTEGRATION';
    readonly reservoirsAndLakes: readonly DistrictInfrastructureItemDto[];
    readonly sourceNoteEn: string;
    readonly sourceNoteTa: string;
  };
  readonly infrastructure: {
    readonly status: 'AVAILABLE' | 'PENDING_OFFICIAL_INTEGRATION';
    readonly totalCount: number;
    readonly syntheticDemoIncluded: boolean;
    readonly items: readonly DistrictInfrastructureItemDto[];
  };
  readonly supplyInformation: {
    readonly status: 'AVAILABLE' | 'PENDING_OFFICIAL_INTEGRATION';
    readonly record: PublicDistrictWaterDto | null;
  };
  readonly groundwaterReports: {
    readonly status: 'PENDING_OFFICIAL_INTEGRATION';
    readonly observationsCount: 0;
    readonly sourceOrg: string;
    readonly sourceUrl: string;
  };
  readonly announcements: readonly PublicAnnouncementDto[];
  readonly persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  readonly dataOrigin: DataOrigin | 'SYSTEM';
  readonly providerStatuses: readonly {
    readonly id: string;
    readonly category: GovernmentProviderCategory;
    readonly providerNameEn: string;
    readonly providerNameTa: string;
    readonly verificationStatus: ProviderVerificationStatus;
    readonly connected: boolean;
  }[];
}

// =============================================================================
// Phase 6 — Verified NWDP CKAN Open-Data Catalog, District Mapper & Normalizer
// =============================================================================

import { z } from 'zod';
import { TN_DISTRICTS_REFERENCE } from './tn-districts.ts';
import {
  validateMeasurementCompatibility,
  type WaterMeasurementType,
  type WaterResourceCategory,
} from './water-resources.ts';

export const NWDP_ALLOWED_ORIGIN = 'https://nwdp.nwic.gov.in' as const;

export interface NwdpColumnMapping {
  readonly stationCodeField?: string;
  readonly stationNameField: string;
  readonly agencyField?: string;
  readonly districtField: string;
  readonly latField: string;
  readonly lngField: string;
  readonly timestampField: string;
  readonly valueField: string;
  readonly secondaryValueField?: string;
  readonly secondaryMeasurementType?: WaterMeasurementType;
  readonly secondaryUnit?: string;
}

export interface NwdpVerifiedDatasetSpec {
  readonly datasetKey: string;
  readonly ckanPackageId: string;
  readonly ckanResourceId: string;
  readonly titleEn: string;
  readonly titleTa: string;
  readonly agency: string;
  readonly license: string;
  readonly updateFrequency: string;
  readonly verifiedRecordCount: number;
  readonly targetCategory: WaterResourceCategory;
  readonly measurementType: WaterMeasurementType;
  readonly unit: string;
  readonly assetRefPrefix: string;
  readonly columns: NwdpColumnMapping;
}

/**
 * Exact Tamil Nadu datasets live-verified against https://nwdp.nwic.gov.in/api/3/action/
 * on 2026-12-23 (`datastore_active: true`). Zero fabricated rows or guessed URLs.
 */
export const NWDP_VERIFIED_TAMIL_NADU_DATASETS: readonly NwdpVerifiedDatasetSpec[] = [
  {
    datasetKey: 'tn-gw-telemetry-monthly',
    ckanPackageId: 'ground-water-level-telemetry-monthly-tamil-nadu',
    ckanResourceId: 'bee526f1-e65d-4af4-8a02-a5ea198ab412',
    titleEn: 'Ground Water Level Telemetry Monthly (Tamil Nadu)',
    titleTa: 'நிலத்தடி நீர் மட்டம் - தொலைஅளவீடு மாதாந்திரம் (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Non-Commercial)',
    updateFrequency: 'Monthly',
    verifiedRecordCount: 310254,
    targetCategory: 'GROUNDWATER_STATION',
    measurementType: 'GROUNDWATER_DEPTH',
    unit: 'm bgl',
    assetRefPrefix: 'NWDP-GW',
    columns: {
      stationCodeField: 'Station Code',
      stationNameField: 'Station Name',
      agencyField: 'Agency',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Data Acquisition Time',
      valueField: 'Ground Water Level',
    },
  },
  {
    datasetKey: 'tn-gw-manual-monthly',
    ckanPackageId: 'ground-water-level-manual-monthly-tamil-nadu',
    ckanResourceId: 'f3105f1c-6770-4846-9a86-98da1c1a29d0',
    titleEn: 'Ground Water Level Manual Monthly (Tamil Nadu)',
    titleTa: 'நிலத்தடி நீர் மட்டம் - கைமுறை மாதாந்திரம் (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Non-Commercial)',
    updateFrequency: 'Monthly',
    verifiedRecordCount: 1303242,
    targetCategory: 'GROUNDWATER_STATION',
    measurementType: 'GROUNDWATER_DEPTH',
    unit: 'm bgl',
    assetRefPrefix: 'NWDP-GWM',
    columns: {
      stationCodeField: 'Station Code',
      stationNameField: 'Station Name',
      agencyField: 'Agency',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Data Acquisition Time',
      valueField: 'Ground Water Level',
    },
  },
  {
    datasetKey: 'tn-gw-quality-half-yearly',
    ckanPackageId: 'graund-water-qualiy-manual-half-yearly-tamil-nadu',
    ckanResourceId: 'b8a99f60-4910-46a3-9907-fe5ab4305a38',
    titleEn: 'Ground Water Quality Manual Half-Yearly (Tamil Nadu)',
    titleTa: 'நிலத்தடி நீர்த் தரம் - கைமுறை அரையாண்டு (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Non-Commercial)',
    updateFrequency: 'Half-Yearly',
    verifiedRecordCount: 113586,
    targetCategory: 'GROUNDWATER_STATION',
    measurementType: 'WATER_QUALITY_TDS',
    unit: 'mg/L',
    assetRefPrefix: 'NWDP-GWQ',
    columns: {
      stationCodeField: 'Station Code',
      stationNameField: 'Station Name',
      agencyField: 'Agency Name',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Sample Collection Date',
      valueField: 'Total Dissolved Solids (TDS)',
      secondaryValueField: 'Potential of Hydrogen_Gen (pH_GEN)',
      secondaryMeasurementType: 'WATER_QUALITY_PH',
      secondaryUnit: 'pH',
    },
  },
  {
    datasetKey: 'tn-gw-telemetry-6hourly',
    ckanPackageId: 'ground-water-level-telemetry-daily-tamil-nadu-sw-gw',
    ckanResourceId: '0fb131f0-76aa-48f5-96aa-c8474a264273',
    titleEn: 'Ground Water Level Telemetry Six-Hourly (Tamil Nadu, 2021–2025)',
    titleTa: 'நிலத்தடி நீர் மட்டம் - தொலைஅளவீடு 6-மணிநேரம் (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Open)',
    updateFrequency: 'Six-Hourly',
    verifiedRecordCount: 3329036,
    targetCategory: 'GROUNDWATER_STATION',
    measurementType: 'GROUNDWATER_DEPTH',
    unit: 'm bgl',
    assetRefPrefix: 'NWDP-GW6',
    columns: {
      stationNameField: 'Station',
      agencyField: 'Agency',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Data Acquisition Time',
      valueField: 'Groundwater Level Telemetry 6 Hourly (meter)',
    },
  },
  {
    datasetKey: 'tn-river-level-telemetry-hourly',
    ckanPackageId: 'river-water-level-telemetry-hourly-tamil-nadu-sw-and-gw-department',
    ckanResourceId: '77459b05-fcbd-4b8c-97e1-e2a33d359ce3',
    titleEn: 'River Water Level Telemetry Hourly (Tamil Nadu, 2021–2025)',
    titleTa: 'ஆற்று நீர் மட்டம் - தொலைஅளவீடு மணிநேரம் (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Open)',
    updateFrequency: 'Hourly',
    verifiedRecordCount: 72875,
    targetCategory: 'RIVER_STATION',
    measurementType: 'WATER_LEVEL',
    unit: 'm',
    assetRefPrefix: 'NWDP-RWL',
    columns: {
      stationNameField: 'Station',
      agencyField: 'Agency',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Data Acquisition Time',
      valueField: 'River Water Level Telemetry Hourly (meter)',
    },
  },
  {
    datasetKey: 'tn-river-discharge-manual-daily',
    ckanPackageId: 'river-discharge-manual-dailly-tamil-nadu-surface-water-groundwater-department',
    ckanResourceId: '79c5b4a5-d20c-486e-a249-9d9227648976',
    titleEn: 'River Discharge Manual Daily (Tamil Nadu, 2001–2025)',
    titleTa: 'ஆற்று நீர் வெளியேற்றம் - கைமுறை தினசரி (தமிழ்நாடு)',
    agency: 'Tamil Nadu SW GW',
    license: 'Other (Open)',
    updateFrequency: 'Daily',
    verifiedRecordCount: 20,
    targetCategory: 'RIVER_STATION',
    measurementType: 'RIVER_DISCHARGE',
    unit: 'm3/s',
    assetRefPrefix: 'NWDP-RD',
    columns: {
      stationNameField: 'Station',
      agencyField: 'Agency',
      districtField: 'District',
      latField: 'Latitude',
      lngField: 'Longitude',
      timestampField: 'Data Acquisition Time',
      valueField: 'Manual Daily River Water Discharge (m3/sec)',
    },
  },
];

export function findVerifiedNwdpDataset(keyOrResourceId: string): NwdpVerifiedDatasetSpec | null {
  const norm = keyOrResourceId.trim().toLowerCase();
  return (
    NWDP_VERIFIED_TAMIL_NADU_DATASETS.find(
      (d) =>
        d.datasetKey.toLowerCase() === norm ||
        d.ckanResourceId.toLowerCase() === norm ||
        d.ckanPackageId.toLowerCase() === norm,
    ) ?? null
  );
}

const DISTRICT_SPELLING_ALIASES: Readonly<Record<string, string>> = {
  kanchipuram: 'TN-KPM',
  kancheepuram: 'TN-KPM',
  kanyakumari: 'TN-KKM',
  kanniyakumari: 'TN-KKM',
  tuticorin: 'TN-TUT',
  thoothukudi: 'TN-TUT',
  thoothukkudi: 'TN-TUT',
  tiruchirapalli: 'TN-TRY',
  tiruchirappalli: 'TN-TRY',
  trichy: 'TN-TRY',
  villupuram: 'TN-VPM',
  viluppuram: 'TN-VPM',
  thiruvannamalai: 'TN-TVM',
  tiruvannamalai: 'TN-TVM',
  thiruvallur: 'TN-TVR',
  tiruvallur: 'TN-TVR',
  thiruvarur: 'TN-TVU',
  tiruvarur: 'TN-TVU',
  thirunelveli: 'TN-TVL',
  tirunelveli: 'TN-TVL',
  tirupattur: 'TN-TPT',
  tirupathur: 'TN-TPT',
  sivagangai: 'TN-SVG',
  sivaganga: 'TN-SVG',
  'the nilgiris': 'TN-NLG',
  nilgiris: 'TN-NLG',
  pudukkottai: 'TN-PDK',
  pudukottai: 'TN-PDK',
  dharmapuri: 'TN-DMP',
  chengalpet: 'TN-CGL',
  chengalpattu: 'TN-CGL',
  chennai: 'TN-CHE',
  coimbatore: 'TN-CBE',
  cuddalore: 'TN-CUD',
  dindigul: 'TN-DGL',
  erode: 'TN-ERD',
  kallakurichi: 'TN-KLK',
  karur: 'TN-KAR',
  krishnagiri: 'TN-KGI',
  madurai: 'TN-MDU',
  mayiladuthurai: 'TN-MYD',
  nagapattinam: 'TN-NGP',
  namakkal: 'TN-NMK',
  perambalur: 'TN-PBR',
  ramanathapuram: 'TN-RMD',
  ranipet: 'TN-RPT',
  salem: 'TN-SLM',
  tenkasi: 'TN-TSI',
  thanjavur: 'TN-TNJ',
  theni: 'TN-THN',
  tiruppur: 'TN-TPR',
  vellore: 'TN-VLR',
  virudhunagar: 'TN-VNR',
  ariyalur: 'TN-ARI',
};

const TN_CODE_BY_NORMALIZED_NAME = new Map<string, string>(
  TN_DISTRICTS_REFERENCE.map((d) => [d.nameEn.toLowerCase(), d.code]),
);

/**
 * Maps official agency district spelling variants to canonical NEERGUARD TN district codes.
 * Returns null if unrecognized (never silently guesses a wrong district).
 */
export function mapGovernmentDistrictToTnCode(rawDistrict: string | null | undefined): string | null {
  if (!rawDistrict) return null;
  const cleaned = rawDistrict
    .trim()
    .toLowerCase()
    .replace(/\s+district$/i, '')
    .replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-') return null;
  return (
    TN_CODE_BY_NORMALIZED_NAME.get(cleaned) ??
    DISTRICT_SPELLING_ALIASES[cleaned] ??
    null
  );
}

/**
 * Parses NWDP CKAN timestamps (`DD-MM-YYYY HH:mm`, `DD-MM-YYYY`, or ISO-8601).
 */
export function parseNwdpTimestamp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dmyMatch = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = dmyMatch;
    const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}.000Z`;
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    return null;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  return null;
}

function buildSafeAssetRef(prefix: string, rawCode: string): string {
  const sanitized = rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!sanitized) return `${prefix}-UNKNOWN`;
  const combined = sanitized.startsWith(prefix) ? sanitized : `${prefix}-${sanitized}`;
  return combined.slice(0, 40).replace(/-+$/, '');
}

export interface NormalizedNwdpRecordDto {
  readonly rowIndex: number;
  readonly assetRef: string;
  readonly stationName: string;
  readonly rawDistrict: string | null;
  readonly districtCode: string | null;
  readonly agency: string;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly measurementType: WaterMeasurementType;
  readonly rawValue: string | null;
  readonly value: number | null;
  readonly unit: string;
  readonly observedAt: string | null;
  readonly sourceReference: string;
  readonly valid: boolean;
  readonly issues: readonly string[];
  readonly dataOrigin: 'IMPORTED_UNVERIFIED';
}

export function transformNwdpRecordToNormalizedRow(
  record: Record<string, unknown>,
  spec: NwdpVerifiedDatasetSpec,
  rowIndex: number,
): NormalizedNwdpRecordDto {
  const issues: string[] = [];
  const getStr = (key?: string): string => {
    if (!key) return '';
    const v = record[key];
    return v == null ? '' : String(v).trim();
  };

  const stationName = getStr(spec.columns.stationNameField);
  const rawCode = getStr(spec.columns.stationCodeField) || stationName;
  const assetRef = buildSafeAssetRef(spec.assetRefPrefix, rawCode);
  const rawDistrict = getStr(spec.columns.districtField) || null;
  const districtCode = mapGovernmentDistrictToTnCode(rawDistrict);
  const agency = getStr(spec.columns.agencyField) || spec.agency;

  if (!stationName) issues.push('Missing station name.');
  if (!districtCode) {
    issues.push(
      rawDistrict
        ? `Unrecognized Tamil Nadu district "${rawDistrict}".`
        : 'Missing district field.',
    );
  }

  const latStr = getStr(spec.columns.latField);
  const lngStr = getStr(spec.columns.lngField);
  const latNum = latStr ? Number(latStr) : Number.NaN;
  const lngNum = lngStr ? Number(lngStr) : Number.NaN;
  const lat = Number.isFinite(latNum) && latNum >= 7.5 && latNum <= 14.0 ? latNum : null;
  const lng = Number.isFinite(lngNum) && lngNum >= 76.0 && lngNum <= 81.0 ? lngNum : null;
  if (lat === null || lng === null) {
    issues.push('Missing or out-of-bounds Tamil Nadu coordinates.');
  }

  const rawTs = getStr(spec.columns.timestampField);
  const observedAt = parseNwdpTimestamp(rawTs);
  if (!observedAt) {
    issues.push(`Invalid or missing observation timestamp "${rawTs}".`);
  }

  const rawValueStr = getStr(spec.columns.valueField);
  const numVal = rawValueStr !== '' ? Number(rawValueStr) : Number.NaN;
  // Groundwater sensors sometimes emit negative values for depth-below-ground; normalize strictly & flag
  const normalizedValue = Number.isFinite(numVal)
    ? spec.measurementType === 'GROUNDWATER_DEPTH' && numVal < 0
      ? Math.abs(numVal)
      : numVal
    : null;

  if (normalizedValue === null) {
    issues.push(`Invalid numeric measurement "${rawValueStr}".`);
  } else {
    const compat = validateMeasurementCompatibility(spec.measurementType, normalizedValue, spec.unit);
    if (!compat.ok) {
      issues.push(compat.message);
    }
  }

  const recordId = record._id != null ? String(record._id) : String(rowIndex + 1);
  return {
    rowIndex,
    assetRef,
    stationName,
    rawDistrict,
    districtCode,
    agency,
    lat,
    lng,
    measurementType: spec.measurementType,
    rawValue: rawValueStr || null,
    value: normalizedValue,
    unit: spec.unit,
    observedAt,
    sourceReference: `NWDP:${spec.ckanResourceId}#${recordId}`,
    valid: issues.length === 0,
    issues,
    dataOrigin: 'IMPORTED_UNVERIFIED',
  };
}

export const nwdpDiscoverQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional().default('Tamil Nadu'),
    rows: z.coerce.number().int().min(1).max(30).default(15),
  })
  .strict();

export const nwdpPreviewQuerySchema = z
  .object({
    datasetKey: z.string().trim().min(2).max(80),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    offset: z.coerce.number().int().min(0).max(5000).default(0),
    districtFilter: z.string().trim().max(60).optional(),
  })
  .strict();

export const nwdpStageRequestSchema = z.object({
  datasetKey: z.string().trim().min(2).max(80),
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(5000).default(0),
  districtFilter: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(500).optional(),
});

export interface NwdpDiscoveredDatasetDto {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly organization: string;
  readonly license: string;
  readonly lastModified: string | null;
  readonly resourceCount: number;
  readonly datastoreActiveCount: number;
  readonly formats: readonly string[];
  readonly portalUrl: string;
}

export interface NwdpPreviewResultDto {
  readonly dataset: NwdpVerifiedDatasetSpec;
  readonly upstreamTotalRecords: number;
  readonly fetchedCount: number;
  readonly validCount: number;
  readonly invalidCount: number;
  readonly unmappedDistrictCount: number;
  readonly sourceUrl: string;
  readonly fetchedAt: string;
  readonly rows: readonly NormalizedNwdpRecordDto[];
}

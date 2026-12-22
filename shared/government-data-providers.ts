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
    notesEn: 'Adapter interface implemented; zero live WRD readings or storage figures are assumed or fabricated.',
    notesTa: 'இடைமுகம் தயாராக உள்ளது; நேரடி WRD அளவீடுகள் எதுவும் உருவாக்கப்படவில்லை.',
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
    integrationMethod: 'PORTAL_BULK_DOWNLOAD',
    endpointUrl: null,
    authenticationRequirementEn: 'Portal registration may be required for bulk groundwater time-series downloads.',
    authenticationRequirementTa: 'மொத்த நிலத்தடி நீர் தரவு பதிவிறக்கத்திற்கு இணையதளப் பதிவு தேவைப்படலாம்.',
    licenseEn: 'National Data Sharing and Accessibility Policy (NDSAP) with source attribution.',
    licenseTa: 'தேசிய தரவுப் பகிர்வுக் கொள்கை (NDSAP) — மூலக் குறிப்புடன்.',
    updateFrequencyEn: 'Monthly / quarterly piezometer and observation-well measurements.',
    updateFrequencyTa: 'மாதாந்திர / காலாண்டு கண்காணிப்புக் கிணறு அளவீடுகள்.',
    geographicCoverageEn: 'Tamil Nadu observation wells & aquifers (pending verified import).',
    geographicCoverageTa: 'தமிழ்நாடு கண்காணிப்புக் கிணறுகள் (இறக்குமதி நிலுவையில் உள்ளது).',
    verificationStatus: 'PENDING_OFFICIAL_INTEGRATION',
    connected: false,
    importHistory: [],
    notesEn: 'Groundwater monitoring map layer and district report section display honest pending state until real data arrives.',
    notesTa: 'உண்மையான தரவு இணைக்கப்படும் வரை நிலத்தடி நீர் அறிக்கை நிலுவையில் உள்ளதாகக் காட்டப்படும்.',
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
    notesEn: 'Full layer-by-layer audit documented in docs/GIS_RESOURCE_INVENTORY.md.',
    notesTa: 'விரிவான ஆய்வு docs/GIS_RESOURCE_INVENTORY.md கோப்பில் ஆவணப்படுத்தப்பட்டுள்ளது.',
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

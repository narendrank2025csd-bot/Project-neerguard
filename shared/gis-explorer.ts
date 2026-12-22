import type { DataOrigin } from './enums.ts';
import type { InfrastructureCategory, InfrastructureDataSource } from './infrastructure-intelligence.ts';

/**
 * Shared configuration and contracts for PROJECT NEERGUARD Stage 15D:
 * `NEERGUARD 3D EXPLORER` (MapLibre GL JS + OpenFreeMap + AWS Terrarium DEM).
 *
 * ZERO PAID API KEYS — ZERO FABRICATED POLYGONS OR WATER READINGS.
 * Navigation anchor coordinates below are approximate city/region camera targets
 * used solely to fly the 3D camera (`NAVIGATION_ANCHOR_ONLY`). They are NOT
 * surveyed cadastral centroids or official administrative boundary polygons.
 */

export const EXPLORER_BASEMAP_IDS = ['liberty', 'positron'] as const;
export type ExplorerBasemapId = (typeof EXPLORER_BASEMAP_IDS)[number];

export interface ExplorerBasemapStyleConfig {
  readonly id: ExplorerBasemapId;
  readonly labelEn: string;
  readonly labelTa: string;
  readonly descriptionEn: string;
  readonly descriptionTa: string;
  readonly styleUrl: string;
  readonly attribution: string;
  readonly supports3DBuildings: boolean;
  readonly license: string;
}

export const OPENFREEMAP_BASEMAP_STYLES: Record<ExplorerBasemapId, ExplorerBasemapStyleConfig> = {
  liberty: {
    id: 'liberty',
    labelEn: 'Civic Relief (Liberty)',
    labelTa: 'விவர வரைபடம் (Liberty)',
    descriptionEn: 'Full OpenStreetMap vector detail with waterways, roads, parks, and 3D buildings.',
    descriptionTa: 'நீர்வழிகள், சாலைகள், பூங்காக்கள் மற்றும் 3D கட்டிடங்களுடன் முழு OSM வரைபடம்.',
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    attribution: '© OpenFreeMap © OpenStreetMap contributors',
    supports3DBuildings: true,
    license: 'ODbL (OpenStreetMap) / OpenFreeMap Public Tiles',
  },
  positron: {
    id: 'positron',
    labelEn: 'Clean Light (Positron)',
    labelTa: 'தெளிவான ஒளி வரைபடம் (Positron)',
    descriptionEn: 'Minimal civic light canvas ideal for inspecting terrain relief and water features.',
    descriptionTa: 'நிலத்தோற்றம் மற்றும் நீர் அம்சங்களைத் தெளிவாகப் பார்க்க எளிய வெளிர் வரைபடம்.',
    styleUrl: 'https://tiles.openfreemap.org/styles/positron',
    attribution: '© OpenFreeMap © OpenStreetMap contributors',
    supports3DBuildings: true,
    license: 'ODbL (OpenStreetMap) / OpenFreeMap Public Tiles',
  },
};

export const TERRARIUM_DEM_SOURCE = {
  id: 'neerguard-terrarium-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] as const,
  encoding: 'terrarium' as const,
  tileSize: 256 as const,
  maxzoom: 15 as const,
  defaultExaggeration: 1.5,
  minExaggeration: 0.5,
  maxExaggeration: 3.0,
  attribution: 'Terrain: AWS Open Data / Tilezen (SRTM, GMTED, ETOPO1, USGS 3DEP)',
  license: 'Public Domain / Open Data (multi-source composite)',
};

export const TN_EXPLORER_INITIAL_CAMERA = {
  center: [78.65, 11.12] as [number, number], // [lng, lat] central Tamil Nadu
  zoom: 6.45,
  pitch: 46,
  bearing: -8,
  minZoom: 5.5,
  maxZoom: 18,
  maxPitch: 75,
  maxBounds: [
    [73.5, 6.2], // SW South India margin
    [83.2, 15.2], // NE South India margin
  ] as [[number, number], [number, number]],
};

export interface ExplorerCameraPreset {
  readonly id: string;
  readonly labelEn: string;
  readonly labelTa: string;
  readonly subtitleEn: string;
  readonly subtitleTa: string;
  readonly center: readonly [number, number]; // [lng, lat]
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
  readonly anchorKind: 'STATE_OVERVIEW' | 'TERRAIN_FOCUS' | 'URBAN_HUB';
  readonly districtCode: string | null;
}

export const TN_EXPLORER_CAMERA_PRESETS: readonly ExplorerCameraPreset[] = [
  {
    id: 'tn-state',
    labelEn: 'Tamil Nadu Overview',
    labelTa: 'தமிழ்நாடு முழுக் காட்சி',
    subtitleEn: 'Full state 3D elevation & river corridors',
    subtitleTa: 'முழு மாநில 3D நிலத்தோற்றம் மற்றும் ஆற்றுப் பகுதிகள்',
    center: [78.65, 11.12],
    zoom: 6.45,
    pitch: 46,
    bearing: -8,
    anchorKind: 'STATE_OVERVIEW',
    districtCode: null,
  },
  {
    id: 'western-ghats-nilgiris',
    labelEn: 'Nilgiris & Western Ghats',
    labelTa: 'நீலகிரி & மேற்குத் தொடர்ச்சி மலை',
    subtitleEn: 'High-relief 3D terrain & catchment topography',
    subtitleTa: 'உயர் 3D நிலத்தோற்றம் மற்றும் நீர்ப்பிடிப்பு மலைப்பகுதி',
    center: [76.7, 11.41],
    zoom: 10.6,
    pitch: 64,
    bearing: -35,
    anchorKind: 'TERRAIN_FOCUS',
    districtCode: 'TN-NLG',
  },
  {
    id: 'cauvery-mettur',
    labelEn: 'Cauvery & Mettur Basin',
    labelTa: 'காவிரி & மேட்டூர் வடிநிலம்',
    subtitleEn: 'River valley corridor & surrounding hills',
    subtitleTa: 'ஆற்றுப் பள்ளத்தாக்கு மற்றும் சுற்றுவட்டார மலைகள்',
    center: [77.8, 11.8],
    zoom: 10.4,
    pitch: 58,
    bearing: 28,
    anchorKind: 'TERRAIN_FOCUS',
    districtCode: 'TN-SLM',
  },
  {
    id: 'hub-chennai',
    labelEn: 'Chennai Metro',
    labelTa: 'சென்னை மாநகரம்',
    subtitleEn: 'Coastal urban grid & 3D building extrusions',
    subtitleTa: 'கடற்கரை நகரக் கட்டமைப்பு மற்றும் 3D கட்டிடங்கள்',
    center: [80.2707, 13.0827],
    zoom: 13.2,
    pitch: 58,
    bearing: -18,
    anchorKind: 'URBAN_HUB',
    districtCode: 'TN-CHE',
  },
  {
    id: 'hub-coimbatore',
    labelEn: 'Coimbatore City',
    labelTa: 'கோயம்புத்தூர் மாநகரம்',
    subtitleEn: 'Western corridor urban relief & hills backdrop',
    subtitleTa: 'மேற்குப் பகுதி நகரக் காட்சி & மலைப் பின்னணி',
    center: [76.9558, 11.0168],
    zoom: 12.6,
    pitch: 56,
    bearing: -55,
    anchorKind: 'URBAN_HUB',
    districtCode: 'TN-CBE',
  },
  {
    id: 'hub-madurai',
    labelEn: 'Madurai City',
    labelTa: 'மதுரை மாநகரம்',
    subtitleEn: 'Vaigai river corridor & historic civic core',
    subtitleTa: 'வைகை ஆற்றுப் பகுதி & நகர மையம்',
    center: [78.1198, 9.9252],
    zoom: 13.0,
    pitch: 54,
    bearing: 16,
    anchorKind: 'URBAN_HUB',
    districtCode: 'TN-MDU',
  },
  {
    id: 'hub-trichy',
    labelEn: 'Tiruchirappalli',
    labelTa: 'திருச்சிராப்பள்ளி',
    subtitleEn: 'Cauvery-Kollidam island & central plain',
    subtitleTa: 'காவிரி-கொள்ளிடம் தீவு & மத்திய சமவெளி',
    center: [78.7047, 10.7905],
    zoom: 12.5,
    pitch: 54,
    bearing: -12,
    anchorKind: 'URBAN_HUB',
    districtCode: 'TN-TRY',
  },
];

/**
 * Approximate district HQ navigation anchors (`[lng, lat]`) strictly for
 * interactive camera fly-to across all 38 official Tamil Nadu districts.
 * These are NOT authoritative boundary centroids or surveyed asset positions.
 */
export const TN_DISTRICT_NAV_ANCHORS: Readonly<Record<string, readonly [number, number]>> = {
  'TN-ARI': [79.0766, 11.1401], // Ariyalur
  'TN-CGL': [79.9776, 12.6819], // Chengalpattu
  'TN-CHE': [80.2707, 13.0827], // Chennai
  'TN-CBE': [76.9558, 11.0168], // Coimbatore
  'TN-CUD': [79.7714, 11.748],  // Cuddalore
  'TN-DMP': [78.1582, 12.1211], // Dharmapuri
  'TN-DGL': [77.9803, 10.3673], // Dindigul
  'TN-ERD': [77.7172, 11.341],  // Erode
  'TN-KLK': [78.9597, 11.7384], // Kallakurichi
  'TN-KPM': [79.7036, 12.8342], // Kancheepuram
  'TN-KKM': [77.4344, 8.1833],  // Kanniyakumari (Nagercoil HQ)
  'TN-KAR': [78.0766, 10.9601], // Karur
  'TN-KGI': [78.2137, 12.5186], // Krishnagiri
  'TN-MDU': [78.1198, 9.9252],  // Madurai
  'TN-MYD': [79.6524, 11.1018], // Mayiladuthurai
  'TN-NGP': [79.8449, 10.7672], // Nagapattinam
  'TN-NMK': [78.1674, 11.2194], // Namakkal
  'TN-NLG': [76.695, 11.4102],  // Nilgiris (Udhagamandalam HQ)
  'TN-PBR': [78.8809, 11.2342], // Perambalur
  'TN-PDK': [78.8208, 10.3833], // Pudukkottai
  'TN-RMD': [78.8395, 9.3639],  // Ramanathapuram
  'TN-RPT': [79.333, 12.9229],  // Ranipet
  'TN-SLM': [78.146, 11.6643],  // Salem
  'TN-SVG': [78.4809, 9.8433],  // Sivaganga
  'TN-TSI': [77.3152, 8.9594],  // Tenkasi
  'TN-TNJ': [79.1378, 10.787],  // Thanjavur
  'TN-THN': [77.4768, 10.0104], // Theni
  'TN-TUT': [78.1348, 8.7642],  // Thoothukudi
  'TN-TRY': [78.7047, 10.7905], // Tiruchirappalli
  'TN-TVL': [77.7567, 8.7139],  // Tirunelveli
  'TN-TPT': [78.5731, 12.4966], // Tirupathur
  'TN-TPR': [77.3411, 11.1085], // Tiruppur
  'TN-TVR': [79.9093, 13.1439], // Tiruvallur
  'TN-TVM': [79.0747, 12.2253], // Tiruvannamalai
  'TN-TVU': [79.6368, 10.7725], // Tiruvarur
  'TN-VLR': [79.1325, 12.9165], // Vellore
  'TN-VPM': [79.4861, 11.9401], // Viluppuram
  'TN-VNR': [77.9624, 9.568],   // Virudhunagar
};

export type GisResourceAvailability =
  | 'VERIFIED_LIVE'
  | 'PENDING_LIVE_VERIFICATION'
  | 'RESTRICTED_MANUAL'
  | 'UNAVAILABLE_LICENSE_REVIEW';

export interface PublicExplorerLayerStatusDto {
  readonly layerId: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly sourceOrg: string;
  readonly sourceUrl: string;
  readonly status: GisResourceAvailability;
  readonly notesEn: string;
  readonly notesTa: string;
}

export interface PublicExplorerDistrictSummaryDto {
  readonly code: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly urbanLocalBodiesCount: number;
  readonly ruralLocalBodiesCount: number;
  readonly navAnchor: readonly [number, number] | null; // [lng, lat], approx city HQ only
  readonly navAnchorNote: 'APPROX_CITY_HQ_NAV_ONLY' | 'UNAVAILABLE';
  readonly boundaryPolygonStatus: 'PENDING_OFFICIAL_IMPORT';
}

export interface PublicExplorerMarkerDto {
  readonly id: string;
  readonly assetRef: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly category: InfrastructureCategory;
  readonly districtCode: string;
  readonly districtNameEn: string;
  readonly districtNameTa: string;
  readonly lat: number;
  readonly lng: number;
  readonly dataSource: InfrastructureDataSource;
  readonly isSyntheticDemo: boolean;
}

export interface PublicExplorerOverviewDto {
  readonly persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  readonly dataOrigin: DataOrigin | 'SYSTEM';
  readonly totalDistricts: number;
  readonly verifiedLocalBodies: number;
  readonly mappedInfrastructureCount: number;
  readonly syntheticMarkersIncluded: boolean;
  readonly districts: readonly PublicExplorerDistrictSummaryDto[];
  readonly infrastructureMarkers: readonly PublicExplorerMarkerDto[];
  readonly layerStatuses: readonly PublicExplorerLayerStatusDto[];
  readonly requiredAttributions: readonly string[];
  readonly notice: {
    readonly code:
      | 'LIVE_VERIFIED_PLUS_OPEN_BASEMAP'
      | 'DEMO_MARKERS_INCLUDED'
      | 'OPEN_BASEMAP_ONLY_DB_UNCONFIGURED';
    readonly boundaryDisclaimerEn: string;
    readonly boundaryDisclaimerTa: string;
  };
}

export const EXPLORER_LAYER_INVENTORY: readonly PublicExplorerLayerStatusDto[] = [
  {
    layerId: 'openfreemap-basemap',
    nameEn: 'Vector Basemap & Roads (OpenFreeMap / OSM)',
    nameTa: 'அடிப்படை வரைபடம் & சாலைகள் (OpenFreeMap / OSM)',
    sourceOrg: 'OpenFreeMap / OpenStreetMap',
    sourceUrl: 'https://openfreemap.org/',
    status: 'VERIFIED_LIVE',
    notesEn: 'Active live vector tiles (ODbL). Zero API key required.',
    notesTa: 'செயல்பாட்டில் உள்ள திறந்த வெக்டர் வரைபடம் (ODbL).',
  },
  {
    layerId: 'aws-terrarium-dem',
    nameEn: '3D Terrain Elevation & Hillshade (Terrarium DEM)',
    nameTa: '3D நிலத்தோற்ற உயரம் & நிழல் (Terrarium DEM)',
    sourceOrg: 'AWS Open Data / Tilezen',
    sourceUrl: 'https://registry.opendata.aws/terrain-tiles/',
    status: 'VERIFIED_LIVE',
    notesEn: 'Live raster-dem elevation tiles (SRTM, GMTED, ETOPO1, USGS 3DEP).',
    notesTa: 'செயல்பாட்டில் உள்ள 3D உயரத் தரவு அடுக்கு.',
  },
  {
    layerId: 'osm-waterways-3d-buildings',
    nameEn: 'OSM Waterways & 3D Building Heights',
    nameTa: 'OSM நீர்வழிகள் & 3D கட்டிடங்கள்',
    sourceOrg: 'OpenStreetMap Contributors',
    sourceUrl: 'https://www.openstreetmap.org/',
    status: 'VERIFIED_LIVE',
    notesEn: 'Community-mapped visual display only — not official PWD/CWC hydrology.',
    notesTa: 'சமூக வரைபடக் காட்சி மட்டுமே — அரசு நீர்வள அளவீடு அல்ல.',
  },
  {
    layerId: 'tngis-boundaries',
    nameEn: 'TNGIS State, District, Taluk & Local-Body Polygons',
    nameTa: 'TNGIS மாநில, மாவட்டம், வட்டம் & உள்ளாட்சி எல்லைகள்',
    sourceOrg: 'TNeGA / TNGIS (Govt. of Tamil Nadu)',
    sourceUrl: 'https://tngis.tn.gov.in/',
    status: 'PENDING_LIVE_VERIFICATION',
    notesEn: 'Official GeoServer OGC service documented; GetCapabilities & license pending verification.',
    notesTa: 'அதிகாரப்பூர்வ சேவை ஆவணப்படுத்தப்பட்டுள்ளது; நேரடிச் சரிபார்ப்பு நிலுவையில் உள்ளது.',
  },
  {
    layerId: 'soi-abdb',
    nameEn: 'Survey of India Administrative Boundaries (ABDB)',
    nameTa: 'இந்திய நில அளவைத் துறை எல்லைகள் (ABDB)',
    sourceOrg: 'Survey of India',
    sourceUrl: 'https://onlinemaps.surveyofindia.gov.in/',
    status: 'RESTRICTED_MANUAL',
    notesEn: 'Requires citizen login/declaration and manual Shapefile conversion to GeoJSON.',
    notesTa: 'பதிவு மற்றும் கைமுறை GeoJSON மாற்றம் தேவை.',
  },
  {
    layerId: 'india-wris-hydrology',
    nameEn: 'India-WRIS / CWC Dams, Reservoirs & Canals',
    nameTa: 'India-WRIS / CWC அணைகள், நீர்த்தேக்கங்கள் & கால்வாய்கள்',
    sourceOrg: 'NWIC / Central Water Commission',
    sourceUrl: 'https://indiawris.gov.in/wris/',
    status: 'PENDING_LIVE_VERIFICATION',
    notesEn: 'Official basin layers and weekly CWC bulletins require verified ingestion.',
    notesTa: 'அதிகாரப்பூர்வ நீர்வளத் தரவு இறக்குமதி நிலுவையில் உள்ளது.',
  },
  {
    layerId: 'satellite-imagery',
    nameEn: 'High-Resolution Satellite Imagery',
    nameTa: 'உயர் தெளிவு செயற்கைக்கோள் படங்கள்',
    sourceOrg: 'Commercial / License-Gated Providers',
    sourceUrl: 'https://dataspace.copernicus.eu/',
    status: 'UNAVAILABLE_LICENSE_REVIEW',
    notesEn: 'Excluded from default open build until commercial license or Sentinel-2 pipeline is approved.',
    notesTa: 'உரிம ஆய்வு முடியும் வரை இயல்புநிலைத் தொகுப்பில் இணைக்கப்படவில்லை.',
  },
];

export const EXPLORER_REQUIRED_ATTRIBUTIONS: readonly string[] = [
  '© OpenFreeMap',
  '© OpenStreetMap contributors (ODbL)',
  'Terrain: AWS Open Data / Tilezen (SRTM, GMTED, ETOPO1, USGS 3DEP)',
];

/**
 * 14-layer Citizen Interactive GIS Map architecture (Stage 15E).
 * Unavailable layers stay discoverable in the layer panel with honest status indicators.
 */
export const CITIZEN_GIS_LAYER_IDS = [
  'district_boundaries',
  'taluk_boundaries',
  'municipalities',
  'town_panchayats',
  'village_panchayats',
  'wards_localities',
  'rivers_waterways',
  'lakes_ponds',
  'reservoirs_dams',
  'water_treatment_plants',
  'pumping_stations',
  'distribution_infrastructure',
  'groundwater_monitoring',
  'citizen_reported_issues',
] as const;
export type CitizenGisLayerId = (typeof CITIZEN_GIS_LAYER_IDS)[number];

export type CitizenGisLayerGroup = 'ADMINISTRATIVE' | 'HYDROLOGY' | 'INFRASTRUCTURE' | 'CITIZEN';

export type CitizenGisLayerAvailability =
  | 'LIVE_OPEN_BASEMAP'
  | 'DYNAMIC_INFRASTRUCTURE'
  | 'PENDING_OFFICIAL_IMPORT';

export interface CitizenGisLayerDefinition {
  readonly id: CitizenGisLayerId;
  readonly group: CitizenGisLayerGroup;
  readonly labelEn: string;
  readonly labelTa: string;
  readonly sourceLabelEn: string;
  readonly sourceLabelTa: string;
  readonly defaultAvailability: CitizenGisLayerAvailability;
  readonly notesEn: string;
  readonly notesTa: string;
}

export const CITIZEN_GIS_LAYERS: readonly CitizenGisLayerDefinition[] = [
  {
    id: 'district_boundaries',
    group: 'ADMINISTRATIVE',
    labelEn: 'Tamil Nadu district boundaries',
    labelTa: 'தமிழ்நாடு மாவட்ட எல்லைகள்',
    sourceLabelEn: 'TNGIS / Survey of India ABDB',
    sourceLabelTa: 'TNGIS / இந்திய நில அளவைத் துறை',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: '38 district jump anchors active; official boundary polygons pending import.',
    notesTa: '38 மாவட்டப் புள்ளிகள் உள்ளன; அதிகாரப்பூர்வ எல்லை வரைபடங்கள் நிலுவையில் உள்ளன.',
  },
  {
    id: 'taluk_boundaries',
    group: 'ADMINISTRATIVE',
    labelEn: 'Taluk boundaries',
    labelTa: 'வட்ட (தாலுகா) எல்லைகள்',
    sourceLabelEn: 'TNGIS / Survey of India ABDB',
    sourceLabelTa: 'TNGIS / இந்திய நில அளவைத் துறை',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: 'Awaiting verified official taluk polygon import.',
    notesTa: 'அதிகாரப்பூர்வ வட்ட எல்லைகள் இறக்குமதி நிலுவையில் உள்ளது.',
  },
  {
    id: 'municipalities',
    group: 'ADMINISTRATIVE',
    labelEn: 'Municipalities',
    labelTa: 'நகராட்சிகள்',
    sourceLabelEn: 'DMA / TNGIS Urban Local Bodies',
    sourceLabelTa: 'DMA / TNGIS நகர்ப்புற உள்ளாட்சிகள்',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: '25 corporations verified in directory; municipality polygons pending import.',
    notesTa: '25 மாநகராட்சிகள் சரிபார்க்கப்பட்டன; நகராட்சி எல்லைகள் நிலுவையில் உள்ளன.',
  },
  {
    id: 'town_panchayats',
    group: 'ADMINISTRATIVE',
    labelEn: 'Town Panchayats',
    labelTa: 'பேரூராட்சிகள்',
    sourceLabelEn: 'Directorate of Town Panchayats / TNGIS',
    sourceLabelTa: 'பேரூராட்சிகள் இயக்குநரகம் / TNGIS',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: 'Awaiting official town panchayat dataset and boundaries.',
    notesTa: 'பேரூராட்சித் தரவு மற்றும் எல்லைகள் நிலுவையில் உள்ளன.',
  },
  {
    id: 'village_panchayats',
    group: 'ADMINISTRATIVE',
    labelEn: 'Village Panchayats',
    labelTa: 'கிராம ஊராட்சிகள்',
    sourceLabelEn: 'RD&PR / TNGIS Rural Local Bodies',
    sourceLabelTa: 'ஊரக வளர்ச்சித் துறை / TNGIS',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: '37 district panchayats verified; village panchayat polygons pending bulk import.',
    notesTa: '37 மாவட்ட ஊராட்சிகள் உள்ளன; கிராம ஊராட்சி எல்லைகள் நிலுவையில் உள்ளன.',
  },
  {
    id: 'wards_localities',
    group: 'ADMINISTRATIVE',
    labelEn: 'Wards and localities',
    labelTa: 'வார்டுகள் மற்றும் பகுதிகள்',
    sourceLabelEn: 'Urban Local Bodies / TNGIS',
    sourceLabelTa: 'உள்ளாட்சி அமைப்புகள் / TNGIS',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: 'No ward polygons fabricated; pending verified ULB GeoJSON ingestion.',
    notesTa: 'போலி வார்டு எல்லைகள் இல்லை; சரிபார்க்கப்பட்ட GeoJSON இறக்குமதி நிலுவையில் உள்ளது.',
  },
  {
    id: 'rivers_waterways',
    group: 'HYDROLOGY',
    labelEn: 'Rivers and waterways',
    labelTa: 'ஆறுகள் மற்றும் நீர்வழிகள்',
    sourceLabelEn: 'OpenStreetMap (visual layer)',
    sourceLabelTa: 'OpenStreetMap (காட்சி அடுக்கு)',
    defaultAvailability: 'LIVE_OPEN_BASEMAP',
    notesEn: 'Live visual river/stream/canal features from OSM (not WRD/CWC telemetry).',
    notesTa: 'OSM நேரடி நீர்வழிக் காட்சி (WRD/CWC அளவீடு அல்ல).',
  },
  {
    id: 'lakes_ponds',
    group: 'HYDROLOGY',
    labelEn: 'Lakes and ponds',
    labelTa: 'ஏரிகள் மற்றும் குளங்கள்',
    sourceLabelEn: 'OpenStreetMap (visual layer)',
    sourceLabelTa: 'OpenStreetMap (காட்சி அடுக்கு)',
    defaultAvailability: 'LIVE_OPEN_BASEMAP',
    notesEn: 'Live visual waterbody polygons from OSM (not live storage levels).',
    notesTa: 'OSM நேரடி ஏரி/குளக் காட்சி (சேமிப்பு அளவீடு அல்ல).',
  },
  {
    id: 'reservoirs_dams',
    group: 'INFRASTRUCTURE',
    labelEn: 'Reservoirs and dams',
    labelTa: 'நீர்த்தேக்கங்கள் மற்றும் அணைகள்',
    sourceLabelEn: 'WRD / India-WRIS / Neerguard Registry',
    sourceLabelTa: 'WRD / India-WRIS / நீர்கார்ட் பதிவேடு',
    defaultAvailability: 'DYNAMIC_INFRASTRUCTURE',
    notesEn: 'Shown when verified database records or non-production demo markers exist.',
    notesTa: 'சரிபார்க்கப்பட்ட பதிவுகள் அல்லது மாதிரிப் பயன்முறைப் புள்ளிகள் இருக்கும்போது காட்டப்படும்.',
  },
  {
    id: 'water_treatment_plants',
    group: 'INFRASTRUCTURE',
    labelEn: 'Water treatment plants',
    labelTa: 'நீர் சுத்திகரிப்பு நிலையங்கள்',
    sourceLabelEn: 'MAWS / Utility Infrastructure Registry',
    sourceLabelTa: 'MAWS / நீர் உள்கட்டமைப்புப் பதிவேடு',
    defaultAvailability: 'DYNAMIC_INFRASTRUCTURE',
    notesEn: 'Shown when verified database records or non-production demo markers exist.',
    notesTa: 'சரிபார்க்கப்பட்ட பதிவுகள் அல்லது மாதிரிப் பயன்முறைப் புள்ளிகள் இருக்கும்போது காட்டப்படும்.',
  },
  {
    id: 'pumping_stations',
    group: 'INFRASTRUCTURE',
    labelEn: 'Pumping stations',
    labelTa: 'நீர் உந்து நிலையங்கள்',
    sourceLabelEn: 'MAWS / Utility Infrastructure Registry',
    sourceLabelTa: 'MAWS / நீர் உள்கட்டமைப்புப் பதிவேடு',
    defaultAvailability: 'DYNAMIC_INFRASTRUCTURE',
    notesEn: 'Shown when verified database records or non-production demo markers exist.',
    notesTa: 'சரிபார்க்கப்பட்ட பதிவுகள் அல்லது மாதிரிப் பயன்முறைப் புள்ளிகள் இருக்கும்போது காட்டப்படும்.',
  },
  {
    id: 'distribution_infrastructure',
    group: 'INFRASTRUCTURE',
    labelEn: 'Water distribution infrastructure',
    labelTa: 'நீர் விநியோக உள்கட்டமைப்பு',
    sourceLabelEn: 'MAWS / Utility Infrastructure Registry',
    sourceLabelTa: 'MAWS / நீர் உள்கட்டமைப்புப் பதிவேடு',
    defaultAvailability: 'DYNAMIC_INFRASTRUCTURE',
    notesEn: 'Overhead tanks, pipelines, monitoring stations & depots when available.',
    notesTa: 'சேமிப்புத் தொட்டிகள், குழாய்கள் மற்றும் கண்காணிப்பு நிலையங்கள் கிடைக்கும்போது காட்டப்படும்.',
  },
  {
    id: 'groundwater_monitoring',
    group: 'HYDROLOGY',
    labelEn: 'Groundwater monitoring locations',
    labelTa: 'நிலத்தடி நீர் கண்காணிப்பு இடங்கள்',
    sourceLabelEn: 'SG&SWRDC / CGWB / NWDP',
    sourceLabelTa: 'SG&SWRDC / CGWB / NWDP',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: 'Awaiting authorised observation-well coordinates and readings.',
    notesTa: 'அங்கீகரிக்கப்பட்ட கண்காணிப்புக் கிணறு ஆயத்தொலைவுகள் நிலுவையில் உள்ளன.',
  },
  {
    id: 'citizen_reported_issues',
    group: 'CITIZEN',
    labelEn: 'Citizen-reported water issues',
    labelTa: 'குடிமக்கள் புகாரளித்த நீர் பிரச்சனைகள்',
    sourceLabelEn: 'Neerguard Citizen Portal (privacy-safe)',
    sourceLabelTa: 'நீர்கார்ட் குடிமக்கள் தளம் (தனியுரிமைப் பாதுகாப்புடன்)',
    defaultAvailability: 'PENDING_OFFICIAL_IMPORT',
    notesEn: 'Aggregate mapped issue hotspots require live PostgreSQL + verified geocoding.',
    notesTa: 'நேரடி PostgreSQL மற்றும் சரிபார்க்கப்பட்ட புவிஇருப்பிடம் தேவை.',
  },
];


# Project Neerguard — GIS Resource Inventory & Data Audit (Stage 15D)

**Audit Date:** 2026-12-22  
**Scope:** Geographic basemaps, administrative boundaries, hydrology, water infrastructure, urban features, terrain/elevation, and satellite imagery for Tamil Nadu (`NEERGUARD 3D EXPLORER`).

This inventory strictly separates resources into four operational states so unverified, restricted, or pending government layers are never misrepresented as live verified datasets inside Project Neerguard:

| Status Code | Meaning |
| --- | --- |
| `VERIFIED_LIVE` | Free, publicly accessible without API keys, verified license/attribution, safe for direct client rendering today. |
| `PENDING_LIVE_VERIFICATION` | Official endpoint/service documented, but live `GetCapabilities`, `TYPENAME` identifiers, CORS headers, or uptime have **not** been directly queried and verified in this environment. |
| `RESTRICTED_MANUAL` | Free or open-government download available only via account registration, OTP/mobile login, portal download, or end-user declaration. Requires manual import (e.g., GeoJSON/PostGIS pipeline) — **not** a public browser API. |
| `UNAVAILABLE_LICENSE_REVIEW` | Commercial, paid, API-key-gated, or restrictive licensing. Not enabled in the default open-source build. |

---

## 1. Summary Matrix by Required Geographic Layer

| Required Layer | Primary Official Source(s) | Current Status in Neerguard 3D Explorer | Notes |
| --- | --- | --- | --- |
| **Base Map (Roads, Urban, Landuse, Labels)** | OpenStreetMap via OpenFreeMap | `VERIFIED_LIVE` | Vector tiles (`liberty` & `positron`), zero API key, ODbL attribution. |
| **3D Buildings** | OpenStreetMap via OpenFreeMap (`building` source layer) | `VERIFIED_LIVE` | `fill-extrusion` using `render_height` / `render_min_height` where mapped (typically zoom >= 13). Coverage varies by town/city. |
| **Terrain / Elevation (DEM)** | AWS Open Data / Tilezen Terrarium (`elevation-tiles-prod`) | `VERIFIED_LIVE` | Free public `raster-dem` tiles (`encoding: 'terrarium'`, maxzoom 15). Aggregates SRTM, GMTED, ETOPO1, USGS 3DEP. |
| **Rivers, Streams, Lakes, Canals (Basemap Display)** | OpenStreetMap via OpenFreeMap (`water`, `waterway` layers) | `VERIFIED_LIVE` | Visual geographic features only — **not** official PWD/WRD/CWC hydrology records or live water levels. |
| **Tamil Nadu State Boundary (Authoritative Vector)** | TNGIS / Survey of India ABDB | `PENDING_LIVE_VERIFICATION` / `RESTRICTED_MANUAL` | Official polygon pending verified download/import. Do not fabricate polygons. |
| **All 38 District Boundaries (Authoritative Vector)** | TNGIS / Survey of India ABDB | `PENDING_LIVE_VERIFICATION` / `RESTRICTED_MANUAL` | All 38 official district metadata rows exist in `shared/tn-admin-directory.ts`; authoritative polygon boundaries are **pending import**. |
| **Taluk Boundaries** | TNGIS / Survey of India ABDB | `PENDING_LIVE_VERIFICATION` / `RESTRICTED_MANUAL` | Requires TNGIS `GetCapabilities` check or SoI Shapefile conversion. |
| **Municipal Corporation Boundaries** | TNGIS / Urban Local Bodies (DMA/GCC) | `PENDING_LIVE_VERIFICATION` | 25 official corporation names verified in directory; GIS polygons pending official import. |
| **Municipality & Town Panchayat Boundaries** | TNGIS / Directorate of Town Panchayats | `PENDING_LIVE_VERIFICATION` | Official vector polygons pending import. |
| **Village & Rural Local Body Boundaries** | TNGIS (Revenue/RD&PR layers) | `PENDING_LIVE_VERIFICATION` | Official village/panchayat polygons pending import. |
| **Corporation Ward Boundaries** | Greater Chennai Corporation / Urban Local Bodies / TNGIS | `PENDING_LIVE_VERIFICATION` | Not yet retrieved; must be ingested per ULB from verified GeoJSON/Shapefile. |
| **Rivers, Dams, Reservoirs, Tanks, Canals (Authoritative GIS)** | India-WRIS / NWDP / TNGIS | `PENDING_LIVE_VERIFICATION` / `RESTRICTED_MANUAL` | Official basin/asset vectors and live storage telemetry require verified WMS/API/bulk import. |
| **Public Water Infrastructure Assets (Neerguard Records)** | Neerguard PostgreSQL (`infrastructure_assets`) | `PENDING_LIVE_VERIFICATION` (DB unconfigured) | Shown only when backed by live PostgreSQL verified rows or explicitly marked `SYNTHETIC_DEMO` in non-production demo mode. Zero fabricated points in unconfigured mode. |
| **High-Resolution Satellite Imagery** | Commercial / Key-gated providers (Esri, Mapbox, Google, Sentinel Hub) | `UNAVAILABLE_LICENSE_REVIEW` | Not assumed free for unrestricted production use. Omitted from default build until licensing/keys are approved. |

---

## 2. Detailed Source Inventory

### 2.1 Tamil Nadu Geographical Information System (TNGIS)
- **Source Organisation:** Tamil Nadu e-Governance Agency (TNeGA), Government of Tamil Nadu
- **Official URLs:**
  - Portal: `https://tngis.tn.gov.in/`
  - Data Catalogue: `https://tngis.tn.gov.in/data.html`
  - API Directory: `https://tngis.tn.gov.in/api.html`
  - GeoServer OGC Service: `https://tngis.tn.gov.in/geoserver/ows`
- **Documented Protocols & Formats:** WMS `1.1.1`/`1.3.0`, WFS `1.0.0`/`1.1.0`/`2.0.0` (supports `outputFormat=application/json` for GeoJSON), WCS `2.0.1` (`GetCapabilities`).
- **Expected Coverage:** Tamil Nadu state, district, taluk, firka, and village boundaries; rivers, tanks, lakes, reservoirs, drainage basins; roads and public infrastructure.
- **Update Frequency:** Department-managed (varies by line department; verify per layer metadata).
- **Licensing & Attribution:** Government of Tamil Nadu / TNGIS terms (must verify redistribution and public-caching terms before serving derivatives).
- **Access Restrictions:** Live layer identifiers (`TYPENAME`), CORS headers, authentication requirements, and uptime are **unverified** inside this sandboxed runtime.
- **Downloadable / Directly Accessible Status:** **`PENDING_LIVE_VERIFICATION`** — Do **not** hardcode speculative WFS/WMS layer names until `GetCapabilities` is fetched and validated from an approved network context or official import package.

### 2.2 Survey of India (SoI) — Online Maps Portal
- **Source Organisation:** Survey of India, Department of Science & Technology, Government of India
- **Official URL:** `https://onlinemaps.surveyofindia.gov.in/`
- **Dataset:** Administrative Boundary Database (ABDB) — State, District, and Sub-District/Taluk boundaries.
- **Formats:** Primarily ESRI Shapefile (`.shp`) and raster/PDF maps (requires conversion via QGIS or `ogr2ogr` to GeoJSON/WGS84 `EPSG:4326` for web rendering).
- **Coverage:** India (including Tamil Nadu state, districts, and sub-districts).
- **Update Frequency:** Periodic national administrative releases.
- **Licensing & Attribution:** National Geospatial Policy end-user declaration; Survey of India attribution required. Free of cost (`INR 0`) for eligible Indian users, not an anonymous public CDN.
- **Access Restrictions:** Requires user registration/login with Indian mobile verification and declaration acceptance.
- **Downloadable / Directly Accessible Status:** **`RESTRICTED_MANUAL`** — Cannot be fetched automatically from the browser or unauthenticated server. Import manually into PostGIS / validated GeoJSON asset storage after official download.

### 2.3 India-WRIS & National Water Data Portal (NWDP)
- **Source Organisation:** National Water Informatics Centre (NWIC), Central Water Commission (CWC), and ISRO — Ministry of Jal Shakti, Government of India
- **Official URLs:**
  - India-WRIS: `https://indiawris.gov.in/wris/`
  - NWDP: `https://nwdp.nwic.gov.in/`
- **Documented Formats / Services:** WMS (`GetCapabilities`), ArcGIS REST services, portal downloads in GeoJSON, Shapefile, KML, and CSV.
- **Expected Coverage:** Rivers/streams, dams, barrages, reservoirs, lakes/tanks, canals, watersheds, and hydrometeorological stations across Tamil Nadu.
- **Update Frequency:** Daily to weekly for telemetry/reservoir series; periodic for spatial geometries.
- **Licensing & Attribution:** Open government data under National Data Sharing and Accessibility Policy (NDSAP); attribute India-WRIS / NWIC / Ministry of Jal Shakti.
- **Access Restrictions:** Bulk exports and advanced API queries may require portal registration; direct browser CORS and live service endpoints require verification.
- **Downloadable / Directly Accessible Status:** **`PENDING_LIVE_VERIFICATION`** (for WMS/ArcGIS REST endpoints) / **`RESTRICTED_MANUAL`** (for registration-gated bulk downloads).

### 2.4 Central Water Commission (CWC)
- **Source Organisation:** Central Water Commission, Ministry of Jal Shakti, Government of India
- **Official URL:** `https://cwc.gov.in/reservoir-level-storage-bulletin`
- **Dataset:** Weekly Reservoir Level & Storage Bulletins (typically published Thursdays), including Southern Region / Tamil Nadu major reservoirs.
- **Formats:** Bulletin reports / PDFs; structured time-series accessible via NWDP (`https://nwdp.nwic.gov.in/`).
- **Coverage:** Major CWC-monitored reservoirs only (not minor tanks or rural panchayat ponds).
- **Update Frequency:** Weekly (bulletin).
- **Licensing & Attribution:** Government of India / NDSAP open data with attribution to CWC.
- **Access Restrictions:** Not a direct 3D spatial vector boundary service; requires ingestion pipeline (Stage 11 Data Imports) to populate `reservoir_observations`.
- **Downloadable / Directly Accessible Status:** **`PENDING_LIVE_VERIFICATION`** — Used for future verified observation ingestion, **never** substituted with hardcoded figures.

### 2.5 OpenStreetMap (OSM) & OpenFreeMap
- **Source Organisation:** OpenStreetMap Foundation / OpenFreeMap (open-source vector tile host)
- **Official URLs:**
  - OpenStreetMap: `https://www.openstreetmap.org/`
  - OpenFreeMap: `https://openfreemap.org/`
  - Styles used:
    - `https://tiles.openfreemap.org/styles/liberty`
    - `https://tiles.openfreemap.org/styles/positron`
- **Formats:** MapLibre GL Style JSON + OpenMapTiles-schema vector tiles (`.pbf`), glyphs, sprites.
- **Coverage:** Complete Tamil Nadu basemap — roads, rail, urban landuse, towns/cities, rivers, lakes, reservoirs, canals, parks, and mapped 3D building heights (`render_height` / `render_min_height`).
- **Update Frequency:** Continuous community edits (OSM); periodic OpenFreeMap planet rebuilds.
- **Licensing & Attribution:** Open Database License (ODbL). Mandatory visible attribution: `© OpenFreeMap © OpenStreetMap contributors`.
- **Access Restrictions:** None (no API key, no signup, HTTPS CORS-enabled). Fair-use public infrastructure — self-host vector tiles if high traffic warrants it in production.
- **Downloadable / Directly Accessible Status:** **`VERIFIED_LIVE`** — Active primary basemap and 3D building geometry source in `NEERGUARD 3D EXPLORER`.

### 2.6 AWS Open Data — Tilezen Terrarium DEM (3D Terrain)
- **Source Organisation:** Registry of Open Data on AWS / Tilezen Terrain Tiles (aggregating SRTM, GMTED, ETOPO1, USGS 3DEP)
- **Tile URL Template:** `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`
- **Format:** PNG `raster-dem` (`encoding: 'terrarium'`, `tileSize: 256`, `maxzoom: 15`; elevation in meters = `(R * 256 + G + B / 256) - 32768`).
- **Coverage:** Global including full Tamil Nadu (Western Ghats, Nilgiris, Anamalai, Eastern Ghats, coastal plains).
- **Update Frequency:** Static/infrequent global DEM composite.
- **Licensing & Attribution:** Open public terrain data (per-source notices for SRTM/USGS/GMTED/ETOPO1 via Tilezen/Mapzen Terrain Tiles documentation).
- **Access Restrictions:** None (no API key, public S3 bucket).
- **Downloadable / Directly Accessible Status:** **`VERIFIED_LIVE`** — Powers interactive 3D terrain elevation and hillshade in `NEERGUARD 3D EXPLORER`.

### 2.7 Satellite Imagery Providers
- **Examples:** Mapbox Satellite, Google Satellite / Photorealistic 3D Tiles, Esri World Imagery, Copernicus Sentinel-2 (via Sentinel Hub / CDSE).
- **Licensing & Attribution:** Commercial licenses require paid plans and/or API keys; Copernicus Sentinel-2 offers free scientific/open-access data but requires account registration, cloud-masking/mosaicking, and tile hosting pipeline.
- **Access Restrictions:** API keys, billing, or redistribution terms prohibit bundling unauthenticated commercial satellite tiles as a free default.
- **Downloadable / Directly Accessible Status:** **`UNAVAILABLE_LICENSE_REVIEW`** — Explicitly excluded from the default open-source 3D Explorer until an organisation-approved license/key or self-hosted Sentinel-2 mosaic pipeline is configured.

---

## 3. Recommended Official Import Pipeline (Future Stage)

1. Obtain official Tamil Nadu state, 38 district, taluk, and ULB/ward polygons from **Survey of India ABDB** or verified **TNGIS** `GetCapabilities` exports.
2. Validate projection (`EPSG:4326`), topology, and align `district_code` strictly to `shared/tn-admin-directory.ts` (`TN-ARI` through `TN-VNR`).
3. Store approved vector layers in PostgreSQL/PostGIS (or versioned static GeoJSON artifacts verified with provenance metadata) with explicit `sourceOrg`, `sourceUrl`, `license`, and `retrievedAt`.
4. Never mix OSM community waterways or `SYNTHETIC_DEMO` markers with verified government operational water readings.

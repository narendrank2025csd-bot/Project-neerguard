# Tamil Nadu Administrative Directory

Dataset version: `2026.12.1`
Last retrieved / reviewed: `2026-12-22`
Runtime source of truth: `shared/tn-admin-directory.ts` (districts reused from `shared/tn-districts.ts`)

## Purpose

Replaces the legacy 4-district citizen portal fallback with a maintainable, hierarchical Tamil Nadu administrative directory supporting:

```text
Tamil Nadu (TN-STATE)
  └── District (38 revenue districts, TN-ARI … TN-VNR)
        ├── Taluk / Revenue Subdivision (optional; pending official bulk import)
        └── Local Body (URBAN or RURAL, explicit type)
              ├── Ward (optional; pending official bulk import)
              └── Locality / Town / Village (optional; pending official bulk import)
```

All foreign keys and API references use **stable IDs** (for example `TN-CHE`, `TN-CORP-CHE`, `TN-DP-CBE`) rather than mutable English or Tamil display names.

No fabricated coordinates, polygons, ward names, village lists, or water supply readings are included.

## Verified Records vs Published Government Counts

| Tier | Classification | Individually Verified & Loaded | Official Published Reference Count | Status | Source |
| :--- | :--- | ---: | :--- | :--- | :--- |
| State | — | 1 | 1 (Tamil Nadu) | `VERIFIED_COMPLETE` | tn.gov.in |
| Revenue Districts | Mixed | **38** | 38 | `VERIFIED_COMPLETE` | `SRC-TN-GOV-DISTRICTS` |
| Municipal Corporations | Urban | **25** | 25 | `VERIFIED_COMPLETE` | `SRC-TN-MAWS-ULB` |
| Municipalities | Urban | **0** | 138–148 | `PENDING_BULK_IMPORT` | `SRC-TN-MAWS-ULB` |
| Town Panchayats | Urban | **0** | 490–528 | `PENDING_BULK_IMPORT` | `SRC-TN-DTP` |
| District Panchayats | Rural | **37** | 37 (Chennai excluded — wholly urban) | `VERIFIED_COMPLETE` | `SRC-TN-RDPR-RLB` |
| Block Panchayats / Panchayat Unions | Rural | **0** | 385 | `PENDING_BULK_IMPORT` | `SRC-TN-RDPR-RLB` |
| Village Panchayats | Rural | **0** | 12,524 | `PENDING_BULK_IMPORT` | `SRC-TN-RDPR-RLB` |
| Taluks / Subdivisions | Mixed | **0** | 200+ | `PENDING_BULK_IMPORT` | `SRC-TNPSC-TALUK` |
| Wards | Mixed | **0** | Not retrieved | `PENDING_BULK_IMPORT` | `SRC-TN-MAWS-ULB` |
| Towns / Villages / Localities | Mixed | **0** | Not retrieved | `PENDING_BULK_IMPORT` | `SRC-TN-RDPR-RLB` |

**Total individually verified local bodies currently loaded: 62** (25 Municipal Corporations + 37 District Panchayats).

## Official Sources Referenced

1. **Tamil Nadu Government District Directory** (`SRC-TN-GOV-DISTRICTS`)
   - URL: https://www.tn.gov.in/district_list.php
   - Retrieved: `2026-12-22`
2. **Municipal Administration & Water Supply (MAWS) / TN Urban Tree** (`SRC-TN-MAWS-ULB`)
   - URL: https://tnurbantree.tn.gov.in/
   - Retrieved: `2026-12-22`
   - Notes: Verified 25 Municipal Corporations including 2024 upgrades (Karaikudi, Namakkal, Pudukkottai, Tiruvannamalai).
3. **Directorate of Town Panchayats (DTP)** (`SRC-TN-DTP`)
   - URL: https://dtp.tn.gov.in/project/reports/Public/About.php
   - Retrieved: `2026-12-22`
   - Notes: Confirms 37 districts (excluding wholly urban Chennai), 17 zones, and 490–528 Town Panchayats depending on municipal upgrade notifications.
4. **Tamil Nadu State Finance Commission (TNSFC) / RD&PR** (`SRC-TN-RDPR-RLB`)
   - URL: https://tnsfc.tn.gov.in/downloads
   - Retrieved: `2026-12-22`
   - Notes: Confirms 37 District Panchayats (excluding Chennai), 385 Panchayat Unions (Blocks), and 12,524 Village Panchayats.
5. **Tamil Nadu Public Service Commission (TNPSC) Districts & Taluks** (`SRC-TNPSC-TALUK`)
   - URL: https://www.tnpsc.gov.in/English/districts.html
   - Retrieved: `2026-12-22`

## Explicit Missing Coverage

- Individual Municipality records (138–148 published; 0 loaded).
- Individual Town Panchayat records (490–528 published; 0 loaded).
- Individual Block Panchayat / Panchayat Union records (385 published; 0 loaded).
- Individual Village Panchayat records (12,524 published; 0 loaded).
- Individual Taluk / Revenue Subdivision records (200+ published; 0 loaded).
- Individual Ward delimitation records and Village/Locality gazetteers.

The Citizen Portal **never blocks complaint submission** due to missing lower-tier lists: citizens can select any of the 38 districts, choose a verified Urban or Rural local body where available, and enter optional ward / town / village / address / landmark text manually.

## Safe Update & Future Official Import Workflow

1. Download official CSV or Excel master exports directly from the government portals above (or LGD — Local Government Directory).
2. Normalize spelling variants (e.g. `Kanyakumari`/`Kanniyakumari`, `Thiruvallur`/`Tiruvallur`, `Sivagangai`/`Sivaganga`) to the existing stable `districtCode` (`TN-*`) rather than creating duplicate district rows.
3. Populate stable IDs (`TN-MUN-*`, `TN-TP-*`, `TN-BP-*`, `TN-VP-*`, `TN-TLK-*`, `TN-WRD-*`), EN/TA names, `effectiveFrom`/`effectiveTo`, `active`, and `sourceId`.
4. Bump `TN_ADMIN_DIRECTORY_VERSION` and `TN_ADMIN_RETRIEVAL_DATE`.
5. Run `npm run test:unit` to confirm zero duplicate IDs, valid parent-child links, and complete EN/TA labels.
6. When PostgreSQL is provisioned, run `npm run db:migrate` (includes additive `0011_tn_admin_directory_and_complaint_locations.sql`) and then load verified rows idempotently into `tn_admin_districts`, `tn_admin_subdivisions`, `tn_local_bodies`, `tn_admin_wards`, and `tn_admin_localities`.

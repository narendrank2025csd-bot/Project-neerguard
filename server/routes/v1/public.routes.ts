import { Router } from 'express';
import { z } from 'zod';
import {
  ANNOUNCEMENT_CATEGORIES,
  WATER_AVAILABILITY_STATES,
  createCitizenComplaintSchema,
} from '../../../shared/citizen-portal.ts';
import {
  LOCAL_BODY_TYPES,
  URBAN_RURAL_CLASSIFICATIONS,
  findAdminDistrictByCode,
  findLocalBodyById,
  getAllAdminDistricts,
  getDirectoryCoverageSummary,
  getDistrictLocalBodyCounts,
  getLocalBodiesByDistrict,
  getSubdivisionsByDistrict,
  getWardsByLocalBody,
  searchAdminLocations,
} from '../../../shared/tn-admin-directory.ts';
import {
  EXPLORER_LAYER_INVENTORY,
  EXPLORER_REQUIRED_ATTRIBUTIONS,
  TN_DISTRICT_NAV_ANCHORS,
  type PublicExplorerDistrictSummaryDto,
  type PublicExplorerMarkerDto,
  type PublicExplorerOverviewDto,
} from '../../../shared/gis-explorer.ts';
import {
  publicWaterObservationsQuerySchema,
  publicWaterResourcesQuerySchema,
} from '../../../shared/water-resources.ts';
import { AppError } from '../../middleware/error-handler.ts';
import type { CitizenPortalService } from '../../services/citizen-portal.service.ts';
import { GovernmentDataProvidersService } from '../../services/government-data-providers.service.ts';
import { NWDP_VERIFIED_TAMIL_NADU_DATASETS } from '../../../shared/government-data-providers.ts';
import type { InfrastructureIntelligenceService } from '../../services/infrastructure-intelligence.service.ts';

const districtsQuerySchema = z
  .object({
    availability: z.enum(WATER_AVAILABILITY_STATES).optional(),
    search: z.string().trim().max(80).optional(),
  })
  .strict();

const announcementsQuerySchema = z
  .object({
    category: z.enum(ANNOUNCEMENT_CATEGORIES).optional(),
  })
  .strict();

const locationDistrictsQuerySchema = z
  .object({
    search: z.string().trim().max(80).optional(),
  })
  .strict();

const localBodiesQuerySchema = z
  .object({
    urbanRural: z.enum(URBAN_RURAL_CLASSIFICATIONS).optional(),
    type: z.enum(LOCAL_BODY_TYPES).optional(),
    search: z.string().trim().max(80).optional(),
  })
  .strict();

const locationSearchQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional().default(''),
    districtCode: z.string().trim().max(24).optional(),
    urbanRural: z.enum(URBAN_RURAL_CLASSIFICATIONS).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

/**
 * Public Citizen Portal API (`/api/v1/public`).
 * Exposes read-only public water information, announcements, non-PII complaint
 * submission/tracking, and aggregate complaint metrics tagged `SYNTHETIC_DEMO`.
 * Zero external AI or Gemini API calls are performed.
 */
export function createPublicPortalRouter(deps: {
  citizenPortalService: CitizenPortalService;
  infrastructureService?: InfrastructureIntelligenceService;
}): Router {
  const router = Router();
  const dataProvidersService = new GovernmentDataProvidersService(
    deps.citizenPortalService,
    deps.infrastructureService,
  );

  const makeMeta = (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    origin?: 'SYNTHETIC_DEMO' | 'MANUAL_ENTRY' | 'SYSTEM',
  ) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin: origin ?? deps.citizenPortalService.getPublicDataOrigin(),
  });

  router.get('/overview', async (req, res, next) => {
    try {
      const data = await deps.citizenPortalService.getOverview();
      res.status(200).json({
        data,
        meta: makeMeta(req, data.dataOrigin === 'SYNTHETIC_DEMO' ? 'SYNTHETIC_DEMO' : data.dataOrigin === 'MANUAL_ENTRY' ? 'MANUAL_ENTRY' : 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/districts', async (req, res, next) => {
    const parsed = districtsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid public district query parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }

    try {
      const data = await deps.citizenPortalService.getDistricts(parsed.data);
      const origin =
        deps.citizenPortalService.getPersistenceMode() === 'IN_MEMORY_DEMO'
          ? 'SYNTHETIC_DEMO'
          : 'SYSTEM';
      res.status(200).json({
        data,
        meta: makeMeta(req, origin),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/announcements', (req, res, next) => {
    const parsed = announcementsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid announcement query parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }

    const origin =
      deps.citizenPortalService.getPersistenceMode() === 'IN_MEMORY_DEMO'
        ? 'SYNTHETIC_DEMO'
        : 'SYSTEM';
    res.status(200).json({
      data: deps.citizenPortalService.getAnnouncements(parsed.data.category),
      meta: makeMeta(req, origin),
    });
  });

  // --- Government Water Data Access Architecture & District Water Information Profile ---

  router.get('/data-providers', (req, res) => {
    res.status(200).json({
      data: dataProvidersService.listProviders(),
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/data-providers/nwdp-catalog', (req, res) => {
    res.status(200).json({
      data: {
        portalOrigin: 'https://nwdp.nwic.gov.in',
        verifiedAt: '2026-12-23',
        datasets: NWDP_VERIFIED_TAMIL_NADU_DATASETS.map((d) => ({
          datasetKey: d.datasetKey,
          ckanPackageId: d.ckanPackageId,
          titleEn: d.titleEn,
          titleTa: d.titleTa,
          agency: d.agency,
          license: d.license,
          updateFrequency: d.updateFrequency,
          verifiedRecordCount: d.verifiedRecordCount,
          targetCategory: d.targetCategory,
          measurementType: d.measurementType,
          unit: d.unit,
        })),
      },
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/districts/:districtCode/profile', async (req, res, next) => {
    try {
      const profile = await dataProvidersService.getDistrictWaterProfile(
        String(req.params.districtCode ?? ''),
      );
      if (!profile) {
        next(new AppError(404, 'UNKNOWN_DISTRICT', 'Selected district was not found.'));
        return;
      }
      res.status(200).json({
        data: profile,
        meta: makeMeta(req, profile.dataOrigin === 'SYNTHETIC_DEMO' ? 'SYNTHETIC_DEMO' : 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Public Tamil Nadu Administrative Location Directory (Non-PII Reference Data) ---

  router.get('/locations/coverage', (req, res) => {
    res.status(200).json({
      data: getDirectoryCoverageSummary(),
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/locations/districts', (req, res, next) => {
    const parsed = locationDistrictsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid location district query parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }

    const districts = getAllAdminDistricts(parsed.data.search).map((d) => ({
      ...d,
      localBodyCounts: getDistrictLocalBodyCounts(d.code),
    }));

    res.status(200).json({
      data: districts,
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/locations/districts/:districtCode/taluks', (req, res, next) => {
    const district = findAdminDistrictByCode(String(req.params.districtCode ?? ''));
    if (!district) {
      next(new AppError(404, 'UNKNOWN_DISTRICT', 'Selected district was not found.'));
      return;
    }

    res.status(200).json({
      data: getSubdivisionsByDistrict(district.code),
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/locations/districts/:districtCode/local-bodies', (req, res, next) => {
    const district = findAdminDistrictByCode(String(req.params.districtCode ?? ''));
    if (!district) {
      next(new AppError(404, 'UNKNOWN_DISTRICT', 'Selected district was not found.'));
      return;
    }

    const parsed = localBodiesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid local body query parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }

    const list = getLocalBodiesByDistrict(district.code, {
      urbanRural: parsed.data.urbanRural,
      localBodyType: parsed.data.type,
      search: parsed.data.search,
    });

    res.status(200).json({
      data: list,
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/locations/local-bodies/:localBodyId/wards', (req, res, next) => {
    const localBody = findLocalBodyById(String(req.params.localBodyId ?? ''));
    if (!localBody) {
      next(new AppError(404, 'UNKNOWN_LOCAL_BODY', 'Selected local body was not found.'));
      return;
    }

    res.status(200).json({
      data: getWardsByLocalBody(localBody.id),
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  router.get('/locations/search', (req, res, next) => {
    const parsed = locationSearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid location search parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }

    const results = searchAdminLocations({
      query: parsed.data.q,
      districtCode: parsed.data.districtCode,
      urbanRural: parsed.data.urbanRural,
      limit: parsed.data.limit,
    });

    res.status(200).json({
      data: results,
      meta: makeMeta(req, 'SYSTEM'),
    });
  });

  // --- Public 3D Geographic Explorer Metadata (Non-PII, Open Basemap + Honest Availability) ---

  router.get('/explorer', async (req, res, next) => {
    try {
      const coverage = getDirectoryCoverageSummary();
      const districts: PublicExplorerDistrictSummaryDto[] = getAllAdminDistricts().map((d) => {
        const counts = getDistrictLocalBodyCounts(d.code);
        const anchor = TN_DISTRICT_NAV_ANCHORS[d.code] ?? null;
        return {
          code: d.code,
          nameEn: d.nameEn,
          nameTa: d.nameTa,
          urbanLocalBodiesCount: counts.urban,
          ruralLocalBodiesCount: counts.rural,
          navAnchor: anchor,
          navAnchorNote: anchor ? 'APPROX_CITY_HQ_NAV_ONLY' : 'UNAVAILABLE',
          boundaryPolygonStatus: 'PENDING_OFFICIAL_IMPORT',
        };
      });

      const infraMode = deps.infrastructureService?.getPersistenceMode() ?? 'UNCONFIGURED';
      let infrastructureMarkers: PublicExplorerMarkerDto[] = [];

      if (deps.infrastructureService && infraMode !== 'UNCONFIGURED') {
        const publicReadScope = {
          hasStatewideRead: true,
          districtIds: [],
          zoneIds: [],
        };
        const features = await deps.infrastructureService.getMapFeatures(publicReadScope);
        infrastructureMarkers = features
          .filter((f) => {
            if (f.coordinateStatus !== 'MAPPED' || f.lat === null || f.lng === null) return false;
            if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng)) return false;
            // Never mix synthetic demo records into live PostgreSQL operational mode.
            if (infraMode === 'POSTGRES' && f.dataSource === 'SYNTHETIC_DEMO') return false;
            return true;
          })
          .map((f) => ({
            id: f.assetRef,
            assetRef: f.assetRef,
            nameEn: f.nameEn,
            nameTa: f.nameTa,
            category: f.category,
            districtCode: f.districtCode,
            districtNameEn: f.districtNameEn,
            districtNameTa: f.districtNameTa,
            lat: f.lat as number,
            lng: f.lng as number,
            dataSource: f.dataSource,
            isSyntheticDemo: f.dataSource === 'SYNTHETIC_DEMO',
          }));
      }

      const syntheticMarkersIncluded = infrastructureMarkers.some((m) => m.isSyntheticDemo);
      const noticeCode =
        infraMode === 'UNCONFIGURED'
          ? 'OPEN_BASEMAP_ONLY_DB_UNCONFIGURED'
          : syntheticMarkersIncluded
            ? 'DEMO_MARKERS_INCLUDED'
            : 'LIVE_VERIFIED_PLUS_OPEN_BASEMAP';

      const payload: PublicExplorerOverviewDto = {
        persistenceMode: infraMode,
        dataOrigin: syntheticMarkersIncluded ? 'SYNTHETIC_DEMO' : 'SYSTEM',
        totalDistricts: districts.length,
        verifiedLocalBodies: coverage.totalVerifiedLocalBodies,
        mappedInfrastructureCount: infrastructureMarkers.length,
        syntheticMarkersIncluded,
        districts,
        infrastructureMarkers,
        layerStatuses: EXPLORER_LAYER_INVENTORY,
        requiredAttributions: EXPLORER_REQUIRED_ATTRIBUTIONS,
        notice: {
          code: noticeCode,
          boundaryDisclaimerEn:
            'Authoritative Tamil Nadu state, district, taluk, and local-body polygon boundaries from TNGIS / Survey of India are pending official import. District jump anchors are approximate headquarters coordinates for 3D camera navigation only.',
          boundaryDisclaimerTa:
            'TNGIS / இந்திய நில அளவைத் துறையின் அதிகாரப்பூர்வ மாநில, மாவட்ட, வட்ட மற்றும் உள்ளாட்சி எல்லை வரைபடங்கள் இறக்குமதி செய்யப்பட வேண்டியுள்ளது. மாவட்டத் தேர்வுகள் 3D கேமரா வழிசெலுத்தலுக்கான உத்தேச தலைமையிட ஆயத்தொலைவுகள் மட்டுமே.',
        },
      };

      res.status(200).json({
        data: payload,
        meta: makeMeta(req, syntheticMarkersIncluded ? 'SYNTHETIC_DEMO' : 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  // --- Public Water Resources API (Strictly Active + Verified + Published + Non-Synthetic) ---

  // Must remain registered before `/water-resources/:assetRef`.
  router.get('/water-resources/summary/districts', async (req, res, next) => {
    try {
      if (!deps.infrastructureService) {
        res.status(200).json({
          data: { persistenceMode: 'UNCONFIGURED', districts: [] },
          meta: makeMeta(req, 'SYSTEM'),
        });
        return;
      }
      const data = await deps.infrastructureService.getPublicDistrictWaterSummary();
      res.status(200).json({
        data,
        meta: makeMeta(req, 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/water-resources', async (req, res, next) => {
    const parsed = publicWaterResourcesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid water resource filter parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }
    try {
      if (!deps.infrastructureService) {
        res.status(200).json({
          data: {
            items: [],
            total: 0,
            page: parsed.data.page,
            limit: parsed.data.limit,
            persistenceMode: 'UNCONFIGURED',
          },
          meta: makeMeta(req, 'SYSTEM'),
        });
        return;
      }
      const data = await deps.infrastructureService.listPublicWaterResources(parsed.data);
      res.status(200).json({
        data,
        meta: makeMeta(req, 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/water-resources/:assetRef', async (req, res, next) => {
    const assetRef = String(req.params.assetRef ?? '').trim();
    if (assetRef.length < 3 || assetRef.length > 40) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Provide a valid water resource reference.'));
      return;
    }
    const parsed = publicWaterObservationsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid observation query parameters.',
          parsed.error.issues,
        ),
      );
      return;
    }
    try {
      if (!deps.infrastructureService) {
        next(
          new AppError(
            404,
            'WATER_RESOURCE_NOT_FOUND',
            'No published water resource was found with that reference.',
          ),
        );
        return;
      }
      const detail = await deps.infrastructureService.getPublicWaterResourceDetail(
        assetRef,
        parsed.data,
      );
      if (!detail) {
        next(
          new AppError(
            404,
            'WATER_RESOURCE_NOT_FOUND',
            'No published water resource was found with that reference.',
          ),
        );
        return;
      }
      res.status(200).json({
        data: detail,
        meta: makeMeta(req, 'SYSTEM'),
      });
    } catch (err) {
      next(err);
    }
  });

  // Must remain registered before `/complaints/:reference` so Express matches `/summary`.
  router.get('/complaints/summary', async (req, res, next) => {
    try {
      const data = await deps.citizenPortalService.getComplaintsSummary();
      res.status(200).json({
        data,
        meta: makeMeta(req),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/complaints', async (req, res, next) => {
    const parsed = createCitizenComplaintSchema.safeParse(req.body);
    if (!parsed.success) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Please check the complaint form fields and try again.',
          parsed.error.issues,
        ),
      );
      return;
    }

    try {
      const created = await deps.citizenPortalService.submitComplaint(parsed.data);
      res.status(201).json({
        data: created,
        meta: makeMeta(req),
      });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('UNKNOWN_DISTRICT:')) {
        next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Selected district is not recognized.',
          ),
        );
        return;
      }
      next(err);
    }
  });

  router.get('/complaints/:reference', async (req, res, next) => {
    const reference = String(req.params.reference ?? '').trim();
    if (reference.length < 4 || reference.length > 40) {
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Enter a valid complaint reference number (e.g. NG-TN-2026-1001).',
        ),
      );
      return;
    }

    try {
      const found = await deps.citizenPortalService.trackComplaint(reference);
      if (!found) {
        next(
          new AppError(
            404,
            'COMPLAINT_NOT_FOUND',
            'No complaint was found with that reference number.',
          ),
        );
        return;
      }

      res.status(200).json({
        data: found,
        meta: makeMeta(req),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

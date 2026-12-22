import { Router } from 'express';
import { z } from 'zod';
import {
  ANNOUNCEMENT_CATEGORIES,
  WATER_AVAILABILITY_STATES,
  createCitizenComplaintSchema,
} from '../../../shared/citizen-portal.ts';
import { AppError } from '../../middleware/error-handler.ts';
import type { CitizenPortalService } from '../../services/citizen-portal.service.ts';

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

/**
 * Public Citizen Portal API (`/api/v1/public`).
 * Exposes read-only public water information, announcements, non-PII complaint
 * submission/tracking, and aggregate complaint metrics tagged `SYNTHETIC_DEMO`.
 * Zero external AI or Gemini API calls are performed.
 */
export function createPublicPortalRouter(deps: {
  citizenPortalService: CitizenPortalService;
}): Router {
  const router = Router();

  const makeMeta = (
    req: Parameters<Parameters<typeof router.get>[1]>[0],
    origin?: 'SYNTHETIC_DEMO' | 'MANUAL_ENTRY' | 'SYSTEM',
  ) => ({
    requestId: req.requestId ?? 'unknown',
    generatedAt: new Date().toISOString(),
    dataOrigin:
      origin ??
      (deps.citizenPortalService.getPersistenceMode() === 'POSTGRES'
        ? ('MANUAL_ENTRY' as const)
        : ('SYNTHETIC_DEMO' as const)),
  });

  router.get('/overview', async (req, res, next) => {
    try {
      const data = await deps.citizenPortalService.getOverview();
      res.status(200).json({
        data,
        meta: makeMeta(req, 'SYNTHETIC_DEMO'),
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
      res.status(200).json({
        data,
        meta: makeMeta(req, 'SYNTHETIC_DEMO'),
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

    res.status(200).json({
      data: deps.citizenPortalService.getAnnouncements(parsed.data.category),
      meta: makeMeta(req, 'SYNTHETIC_DEMO'),
    });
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

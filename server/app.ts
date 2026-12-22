import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { getAllowedOrigins, type AppEnv } from './config/env.ts';
import { apiNotFoundHandler, errorHandler } from './middleware/error-handler.ts';
import { requestIdMiddleware } from './middleware/request-id.ts';
import { createV1Router, type V1RouterDependencies } from './routes/v1/index.ts';

export function createApiApp(env: AppEnv, v1Deps: V1RouterDependencies = {}): express.Express {
  const app = express();
  const isProduction = env.NODE_ENV === 'production';
  const allowedOrigins = getAllowedOrigins(env);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestIdMiddleware);

  app.use(
    helmet({
      // Vite dev middleware injects inline module scripts; enable strict CSP in production builds.
      contentSecurityPolicy: isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              workerSrc: ["'self'", 'blob:'],
              childSrc: ["'self'", 'blob:'],
              styleSrc: ["'self'", "'unsafe-inline'"],
              fontSrc: ["'self'", 'data:', 'https://tiles.openfreemap.org'],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://*.tile.openstreetmap.org',
                'https://tiles.openfreemap.org',
                'https://s3.amazonaws.com',
              ],
              connectSrc: [
                "'self'",
                'https://identitytoolkit.googleapis.com',
                'https://securetoken.googleapis.com',
                'https://tiles.openfreemap.org',
                'https://s3.amazonaws.com',
              ],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res) => {
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please retry later.',
            requestId: req.requestId ?? 'unknown',
          },
        });
      },
    }),
  );

  app.use('/api/v1', createV1Router(env, v1Deps));

  // Any unmatched /api/* path returns a structured JSON 404 (never falls through to SPA HTML)
  app.use('/api', apiNotFoundHandler);

  // Error handler attached to handle /api errors cleanly
  app.use(errorHandler);

  return app;
}

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import {
  getDatabaseConfigDiagnostics,
  loadEnv,
  resolveApplicationDataMode,
} from './server/config/env.ts';
import { closeDatabase } from './server/db/index.ts';
import { errorHandler } from './server/middleware/error-handler.ts';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const dbDiag = getDatabaseConfigDiagnostics(env);
  const dataMode = resolveApplicationDataMode(env);

  if (!dbDiag.configured) {
    console.warn(
      `NEERGUARD DB readiness: mode=${dataMode}, configured=false, missing=${dbDiag.missingRequiredVars.join(',') || 'none'}`,
    );
  } else if (dbDiag.missingRequiredVars.length > 0) {
    console.warn(
      `NEERGUARD DB readiness: mode=${dataMode}, incomplete_params=${dbDiag.missingRequiredVars.join(',')}`,
    );
  }

  const app = createApiApp(env);

  if (env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  const httpServer = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`NEERGUARD server listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; draining HTTP connections and closing database pool.`);
    httpServer.close(async () => {
      try {
        await closeDatabase();
      } catch (err) {
        console.error('Error closing database pool:', err instanceof Error ? err.message : err);
      } finally {
        process.exit(0);
      }
    });
    // Force exit after 10s if sockets stall during shutdown
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Failed to start NEERGUARD server:', err instanceof Error ? err.message : err);
  process.exit(1);
});

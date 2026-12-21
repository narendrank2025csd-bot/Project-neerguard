import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { loadEnv } from './server/config/env.ts';
import { errorHandler } from './server/middleware/error-handler.ts';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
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

  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`NEERGUARD server listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start NEERGUARD server:', err instanceof Error ? err.message : err);
  process.exit(1);
});

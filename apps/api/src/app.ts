import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';

import { AppError } from './core/errors/AppError.js';
import { logger } from './core/logger/index.js';
import { apiRoutes } from './routes/index.js';
import { errorResponse } from './shared/responses/error.js';

const webDir = fileURLToPath(new URL('../../web/dist', import.meta.url));

export function createApp(): Express {
  const app: Express = express();
  // cloudflared berjalan di mesin yang sama
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  const smallJson = express.json({ limit: '100kb' });
  // Kegiatan membawa foto; batasnya diatur di modulnya, setelah pengguna terbukti login
  app.use((req, res, next) =>
    req.path.startsWith('/api/activities') ? next() : smallJson(req, res, next),
  );
  app.use(morgan('dev'));

  app.use('/api', apiRoutes());
  app.use('/api', (_req, res) => errorResponse(res, 'Tidak ditemukan', 404));

  if (existsSync(webDir)) {
    app.use(express.static(webDir));
    // Express 5: pakai app.use sebagai catch-all, bukan app.get('*')
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(join(webDir, 'index.html'));
    });
  }

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof AppError) return errorResponse(res, error.message, error.statusCode);
    const status = (error as { status?: number }).status;
    if (status && status < 500) return errorResponse(res, 'Permintaan tidak valid', status);
    logger.error('Kesalahan tak terduga', error);
    return errorResponse(res, 'Terjadi kesalahan di server', 500);
  };
  app.use(handleError);

  return app;
}

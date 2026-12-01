import express from 'express';
import helmet from 'helmet';

import type { PrescriptionReader } from './ai/prescription-reader.js';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { requireAuth } from './http/auth.js';
import { errorHandler, notFound } from './http/errors.js';
import { authRoutes } from './routes/auth.js';
import { careRoutes } from './routes/care.js';
import { medicineRoutes } from './routes/medicines.js';
import { prescriptionRoutes } from './routes/prescriptions.js';
import { profileRoutes } from './routes/profile.js';
import { scheduleRoutes } from './routes/schedules.js';
import { createUploads } from './uploads.js';

export interface AppDeps {
  config: Config;
  db: Db;
  /** Null when ANTHROPIC_API_KEY is not set: automatic reading is then off. */
  reader: PrescriptionReader | null;
}

/** Builds the Express app. Kept separate from server.ts so tests can run it without opening a port. */
export function createApp({ config, db, reader }: AppDeps) {
  const app = express();
  const uploads = createUploads(config);
  const auth = requireAuth(config, db);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '200kb' }));
  // Responses contain personal health data: never store them in shared caches.
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/auth', authRoutes(config, db));
  app.use('/profile', auth, profileRoutes(db, uploads));
  app.use('/medicines', auth, medicineRoutes(db));
  app.use('/prescriptions', auth, prescriptionRoutes(db, uploads, reader));
  app.use('/care', auth, careRoutes(db));
  app.use('/', auth, scheduleRoutes(db));

  app.use((_req, _res) => {
    throw notFound('This address does not exist.');
  });
  app.use(errorHandler);
  return app;
}

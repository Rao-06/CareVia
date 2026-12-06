import express from 'express';
import helmet from 'helmet';

import { adminRoutes } from './admin/index.js';
import type { PrescriptionReader } from './ai/prescription-reader.js';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { createMailer, type Mailer } from './email.js';
import { requireAuth } from './http/auth.js';
import { errorHandler, notFound } from './http/errors.js';
import { passwordUndoRoutes } from './password-undo.js';
import { emailPreferencesRoutes } from './reminder-emails.js';
import { authRoutes } from './routes/auth.js';
import { careRoutes } from './routes/care.js';
import { medicineRoutes } from './routes/medicines.js';
import { planRoutes } from './routes/plan.js';
import { prescriptionRoutes } from './routes/prescriptions.js';
import { profileRoutes } from './routes/profile.js';
import { reportRoutes } from './routes/reports.js';
import { scheduleRoutes } from './routes/schedules.js';
import { createUploads } from './uploads.js';

export interface AppDeps {
  config: Config;
  db: Db;
  /** Null when no AI key is set (ANTHROPIC_API_KEY / GEMINI_API_KEY): automatic reading is then off. */
  reader: PrescriptionReader | null;
  /** Email sender; defaults to Brevo from the config (off when BREVO_API_KEY / EMAIL_FROM are not set). Tests pass a fake. */
  mailer?: Mailer;
}

/** Builds the Express app. Kept separate from server.ts so tests can run it without opening a port. */
export function createApp({ config, db, reader, mailer }: AppDeps) {
  const app = express();
  const uploads = createUploads(config);
  const auth = requireAuth(config, db);
  const email = mailer ?? createMailer(config);

  app.disable('x-powered-by');
  // Behind a reverse proxy, take the client address from X-Forwarded-For
  // (only from the proxies named in TRUST_PROXY). Off by default.
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  // 200 KB for JSON, except the report email, which carries a PDF and sets its own limit.
  const json = express.json({ limit: '200kb' });
  app.use((req, res, next) => (req.path === '/reports/email' ? next() : json(req, res, next)));
  // Responses contain personal health data: never store them in shared caches.
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Admin dashboard: its own sign-in and session checks (src/admin). Must come
  // before the patient routes, whose catch-all "/" requires a patient token.
  app.use('/admin', adminRoutes(config, db, uploads, email));

  app.use('/auth', authRoutes(config, db, email));
  // "This wasn't me" links from password-change emails: a page, no sign-in.
  app.use('/account/secure', passwordUndoRoutes(db, email));
  app.use('/profile', auth, profileRoutes(db, uploads));
  app.use('/plan', auth, planRoutes(db, uploads));
  app.use('/medicines', auth, medicineRoutes(db, email));
  app.use('/prescriptions', auth, prescriptionRoutes(db, uploads, reader));
  app.use('/care', auth, careRoutes(db, email, uploads));
  app.use('/reports', auth, reportRoutes(email));
  app.use('/email-preferences', auth, emailPreferencesRoutes(db, email));
  app.use('/', auth, scheduleRoutes(db, email));

  app.use((_req, _res) => {
    throw notFound('This address does not exist.');
  });
  app.use(errorHandler);
  return app;
}

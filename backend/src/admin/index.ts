import { Router, type RequestHandler } from 'express';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import type { Mailer } from '../email.js';
import type { Uploads } from '../uploads.js';
import { ApiError, notFound } from '../http/errors.js';
import { adminAccountRoutes } from './account-routes.js';
import { adminAuditRoutes } from './audit-routes.js';
import { adminAuthRoutes } from './auth-routes.js';
import { adminCaregiversRoutes } from './caregivers-routes.js';
import { adminDashboardRoutes } from './dashboard-routes.js';
import { adminPaymentsRoutes } from './payments-routes.js';
import { adminPaymentRequestsRoutes } from './payment-requests-routes.js';
import { adminPlansRoutes } from './plans-routes.js';
import { adminReportsRoutes } from './reports-routes.js';
import { adminSalesRoutes } from './sales-routes.js';
import { requireAdmin, requireCsrfHeader } from './session.js';
import { adminSubscriptionsRoutes } from './subscriptions-routes.js';
import { adminSystemRoutes } from './system-routes.js';
import { adminUsersRoutes } from './users-routes.js';

/**
 * Everything under /admin. Mounted before the patient routes in app.ts.
 *
 * - /admin/auth/*: sign-in, sign-out, current admin.
 * - Every other /admin route requires an active admin session (checked here,
 *   on the server, for every request). Feature routes (dashboard, users,
 *   subscriptions…) are added below as their modules are built.
 *
 * Privacy rule for every admin route: never read or return medicines,
 * prescriptions, schedules, dose records or the health fields of profiles.
 */
export function adminRoutes(config: Config, db: Db, uploads: Uploads, mailer: Mailer): Router {
  const router = Router();
  router.use(requireCsrfHeader);
  router.use('/auth', adminAuthRoutes(config, db, mailer));

  router.use(requireAdmin(config, db));
  // Settings work even before the plan/subscription tables exist: the
  // system page is where an admin sees that the database needs an update.
  router.use('/account', adminAccountRoutes(config, db, mailer));
  router.use('/system', adminSystemRoutes(config, db));
  // The audit log is in db/02-admin.sql, so it works before the plan tables exist.
  router.use('/audit-log', adminAuditRoutes(db));
  router.use(requireAdminSchema(db));
  router.use('/dashboard', adminDashboardRoutes(db));
  router.use('/users', adminUsersRoutes(db));
  router.use('/plans', adminPlansRoutes(db));
  router.use('/subscriptions', adminSubscriptionsRoutes(db));
  router.use('/payments', adminPaymentsRoutes(db));
  router.use('/payment-requests', adminPaymentRequestsRoutes(db, uploads, mailer));
  router.use('/sales', adminSalesRoutes(db));
  router.use('/caregivers', adminCaregiversRoutes(db));
  router.use('/reports', adminReportsRoutes(db));

  // Unknown admin addresses are 404 for a signed-in admin (and 401 otherwise,
  // above), never handed on to the patient routes.
  router.use((_req, _res) => {
    throw notFound('This admin address does not exist.');
  });
  return router;
}

/**
 * The admin pages need db/04-plans.sql and db/05-subscriptions.sql. Until
 * they have run, every admin page (not sign-in) explains what to do instead
 * of failing with a database error. Checked once; cached when present.
 */
function requireAdminSchema(db: Db): RequestHandler {
  let ready = false;
  return async (_req, _res, next) => {
    if (!ready) {
      ready = await db
        .query('SELECT 1 FROM plans, subscriptions, subscription_payments, subscription_history LIMIT 0')
        .then(() => true)
        .catch(() => false);
      if (!ready) {
        next(new ApiError(503, 'database_update_needed', 'The database needs an update: run db/04-plans.sql and db/05-subscriptions.sql (see backend/README.md).'));
        return;
      }
    }
    next();
  };
}

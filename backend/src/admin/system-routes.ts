import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Router } from 'express';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { readerProvider } from '../ai/choose-reader.js';
import { MIN_ADMIN_PASSWORD } from './account-routes.js';
import { PLAN_LIMITS_ENFORCED } from './plans.js';
import { adminSettings } from './session.js';

/**
 * GET /admin/system: what the Settings page shows under "System information"
 * (Module 14). Facts about how the server is set up, so an administrator can
 * tell whether everything is in place.
 *
 * NEVER returns secrets: no database address or password, no JWT secret, no
 * API keys, no file paths, no environment values. Only yes/no and numbers.
 */

/** The backend's version from its package.json (found from src/ or dist/src/). */
function backendVersion(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    try {
      const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: string; version?: string };
      if (pkg.name === 'carevia-backend') return pkg.version ?? 'unknown';
    } catch {
      // not here: look one folder up
    }
    dir = path.dirname(dir);
  }
  return 'unknown';
}

/** Each database setup file and how to tell it has run. */
const SCHEMA_STEPS = [
  { file: '01-schema.sql', label: 'Core tables (accounts, medicines, schedules)', check: `SELECT to_regclass('public.users') IS NOT NULL AS ok` },
  { file: '02-admin.sql', label: 'Admin accounts, sessions and audit log', check: `SELECT to_regclass('public.admin_users') IS NOT NULL AND to_regclass('public.admin_audit_log') IS NOT NULL AS ok` },
  {
    file: '03-account-status.sql',
    label: 'Account status (active, deactivated, deleted)',
    check: `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'status') AS ok`,
  },
  { file: '04-plans.sql', label: 'Basic and Premium plans', check: `SELECT to_regclass('public.plans') IS NOT NULL AS ok` },
  {
    file: '05-subscriptions.sql',
    label: 'Subscriptions and verified payments',
    check: `SELECT to_regclass('public.subscriptions') IS NOT NULL AND to_regclass('public.subscription_payments') IS NOT NULL AND to_regclass('public.subscription_history') IS NOT NULL AS ok`,
  },
  {
    file: '06-plan-benefits.sql',
    label: 'Plan benefits',
    check: `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plans' AND column_name = 'benefits') AS ok`,
  },
  { file: '07-payment-requests.sql', label: 'Payment requests from the app', check: `SELECT to_regclass('public.payment_requests') IS NOT NULL AS ok` },
  { file: '08-email.sql', label: 'Email: account recovery codes and reminder emails', check: `SELECT to_regclass('public.dose_reminder_emails') IS NOT NULL AS ok` },
  {
    file: '09-email-verification.sql',
    label: 'Email verification and admin sign-in codes',
    check: `SELECT to_regclass('public.email_verifications') IS NOT NULL AND to_regclass('public.admin_login_codes') IS NOT NULL AS ok`,
  },
  { file: '10-caregiver-accounts.sql', label: 'Caregiver accounts and suggestions', check: `SELECT to_regclass('public.care_suggestions') IS NOT NULL AS ok` },
  {
    file: '11-leave-requests-and-admin-reset.sql',
    label: 'Caregiver leave requests and admin account recovery',
    check: `SELECT to_regclass('public.admin_password_resets') IS NOT NULL AS ok`,
  },
  {
    file: '12-account-change-undo.sql',
    label: '“This wasn’t me” links after an account change',
    check: `SELECT to_regclass('public.password_change_undos') IS NOT NULL AS ok`,
  },
  {
    file: '13-plan-offers-and-free-mode.sql',
    label: 'Extra Premium offers, and turning plans off',
    check: `SELECT to_regclass('public.app_settings') IS NOT NULL AS ok`,
  },
  {
    file: '14-account-deletion-grace.sql',
    label: '10 days to change your mind after deleting your account',
    check: `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'delete_after') AS ok`,
  },
] as const;

/** How "trust proxy" is set, in words (never the addresses themselves). */
function proxyDescription(value: Config['TRUST_PROXY']): string {
  if (value === false) return 'Off: the server is reached directly';
  if (typeof value === 'number') return `On: ${value} proxy hop${value === 1 ? '' : 's'} in front`;
  return 'On: trusted proxy addresses configured';
}

export function adminSystemRoutes(config: Config, db: Db): Router {
  const router = Router();
  const startedAt = new Date().toISOString();
  const version = backendVersion();

  router.get('/', async (_req, res) => {
    const t0 = performance.now();
    let connected = true;
    try {
      await db.query('SELECT 1');
    } catch {
      connected = false;
    }
    const latencyMs = Math.round(performance.now() - t0);

    const schema = await Promise.all(
      SCHEMA_STEPS.map(async (s) => ({
        file: s.file,
        label: s.label,
        applied: connected ? await db.query<{ ok: boolean }>(s.check).then((r) => Boolean(r.rows[0]?.ok)).catch(() => false) : false,
      })),
    );
    const admins = connected
      ? await db
          .query<{ total: number; super: number }>(`SELECT count(*)::int AS total, count(*) FILTER (WHERE role = 'super_admin')::int AS super FROM admin_users WHERE status = 'active'`)
          .then((r) => r.rows[0]!)
          .catch(() => null)
      : null;
    const s = adminSettings(config);

    res.json({
      server: {
        version,
        environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
        startedAt,
        time: new Date().toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      },
      database: { connected, latencyMs, schema, upToDate: schema.every((x) => x.applied) },
      security: {
        sessionHours: s.sessionHours,
        idleMinutes: s.idleMinutes,
        secureCookie: s.secureCookie,
        trustProxy: proxyDescription(config.TRUST_PROXY),
        signInLimit: '10 attempts per 15 minutes per address',
        minPasswordLength: MIN_ADMIN_PASSWORD,
      },
      features: {
        prescriptionReading: readerProvider(config) !== null,
        /** "claude", "gemini" or null: the service name only, never a key. */
        prescriptionReadingProvider: readerProvider(config),
        planLimitsEnforced: PLAN_LIMITS_ENFORCED,
        paymentGateway: false,
      },
      administrators: admins ? { active: admins.total, superAdministrators: admins.super } : null,
    });
  });

  return router;
}

import { randomUUID } from 'node:crypto';

import bcrypt from 'bcryptjs';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { isoOrNull } from '../db.js';
import { brandedEmail, sendInBackground, type Mailer } from '../email.js';
import { ApiError } from '../http/errors.js';
import { hashCode, MAX_CODE_ATTEMPTS, newCode, sameHash, sixDigitCode, withTables } from '../http/one-time-code.js';
import { rateLimit } from '../http/rate-limit.js';
import { email } from '../http/schemas.js';
import { notifyPasswordChanged } from '../password-undo.js';
import { MIN_ADMIN_PASSWORD } from './account-routes.js';
import { recordAudit } from './audit.js';
import { clearAdminCookie, currentAdmin, requireAdmin, startAdminSession, type AdminRole } from './session.js';

/** Compared against when the email is unknown, so every failed sign-in takes the same time. */
const DUMMY_HASH = bcrypt.hashSync('carevia-admin-timing-equaliser', 12);

const loginBody = z.object({ email, password: z.string().min(1).max(200) });
const verifyBody = z.object({ challengeId: z.string().uuid(), code: sixDigitCode });

const resetRequestBody = z.object({ email });
const resetConfirmBody = z.object({
  email,
  code: sixDigitCode,
  newPassword: z.string().min(MIN_ADMIN_PASSWORD, `Use at least ${MIN_ADMIN_PASSWORD} characters`).max(200),
});

/** How long an admin password reset code works. */
export const ADMIN_RESET_MINUTES = 15;
const withResetTables = <T>(run: () => Promise<T>) => withTables('11-leave-requests-and-admin-reset.sql', 'Admin password reset', run);
const invalidResetCode = () =>
  new ApiError(400, 'invalid_reset_code', 'This code is not correct or has expired. Please ask for a new code.');

/** How long an admin sign-in code works. */
export const ADMIN_CODE_MINUTES = 10;

const invalidCode = () => new ApiError(400, 'invalid_login_code', 'This code is not correct or has expired. Please sign in again to get a new code.');

/** "ad***@gmail.com": enough to recognise the inbox, without spelling out the address. */
const maskEmail = (address: string) => {
  const [name = '', domain = ''] = address.split('@');
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
};

const invalidCredentials = () => new ApiError(401, 'invalid_credentials', 'The email or password is not correct.');

interface AdminRow {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  status: 'active' | 'disabled';
  password_hash: string;
  last_login_at: unknown;
}

const toAdmin = (r: Pick<AdminRow, 'id' | 'email' | 'full_name' | 'role'>, lastLoginAt: string | null) => ({
  id: r.id,
  email: r.email,
  fullName: r.full_name,
  role: r.role,
  lastLoginAt,
});

/**
 * POST /admin/auth/login, POST /admin/auth/login/verify, POST /admin/auth/logout, GET /admin/auth/me,
 * POST /admin/auth/password-reset (+ /confirm): forgot password, by emailed code.
 * Sign-in has two steps when email is set up (Brevo): the password, then a
 * 6-digit code emailed to the admin's address. Without email, the password
 * alone signs in (the server log says so at startup).
 * Sign-ins (successful or not) and sign-outs go to the audit log.
 */
export function adminAuthRoutes(config: Config, db: Db, mailer: Mailer): Router {
  const router = Router();
  const auth = requireAdmin(config, db);
  // Stricter than the patient sign-in: 10 attempts per 15 minutes per address.
  const limiter = rateLimit({ windowMs: 15 * 60_000, max: 10 });
  // Password reset has its own allowance, so asking for a code doesn't block signing in.
  const resetLimiter = rateLimit({ windowMs: 15 * 60_000, max: 10 });

  router.post('/login', limiter, async (req, res) => {
    const body = loginBody.parse(req.body);
    const { rows } = await db.query<AdminRow>(
      `SELECT id, email, full_name, role, status, password_hash, last_login_at FROM admin_users WHERE lower(email) = $1`,
      [body.email],
    );
    const row = rows[0];
    const passwordOk = await bcrypt.compare(body.password, row?.password_hash ?? DUMMY_HASH);

    if (!row || !passwordOk) {
      await recordAudit(db, req, {
        admin: row ? { id: row.id, email: row.email } : null,
        attemptedEmail: body.email,
        action: 'admin.login',
        result: 'failure',
        details: { reason: row ? 'wrong_password' : 'unknown_email' },
      });
      throw invalidCredentials();
    }
    if (row.status !== 'active') {
      await recordAudit(db, req, { admin: { id: row.id, email: row.email }, action: 'admin.login', result: 'denied', details: { reason: 'account_disabled' } });
      // Same answer as a wrong password: don't confirm which accounts exist.
      throw invalidCredentials();
    }

    if (mailer.configured) {
      // Step 2: a code by email. Only the newest code works.
      const id = randomUUID();
      const code = newCode();
      await withTables('09-email-verification.sql', 'Admin sign-in codes', () =>
        db.transaction(async (tx) => {
          await tx.query(`UPDATE admin_login_codes SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [row.id]);
          await tx.query(
            `INSERT INTO admin_login_codes (id, admin_id, code_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
            [id, row.id, hashCode(id, code), ADMIN_CODE_MINUTES],
          );
        }),
      );
      const content = brandedEmail({
        heading: 'Your Carevia admin sign-in code',
        paragraphs: [
          `Hello ${row.full_name},`,
          `Enter this code to finish signing in to the Carevia admin dashboard. It works once and expires in ${ADMIN_CODE_MINUTES} minutes.`,
          'If you didn’t just sign in, someone knows your admin password: change it straight away.',
        ],
        highlight: { label: 'Your sign-in code', value: code },
      });
      try {
        await mailer.send({ to: row.email, subject: `${code} is your Carevia admin sign-in code`, ...content });
      } catch (error) {
        await recordAudit(db, req, { admin: { id: row.id, email: row.email }, action: 'admin.login', result: 'failure', details: { reason: 'code_email_failed' } });
        throw error;
      }
      res.json({ codeRequired: true, challengeId: id, sentTo: maskEmail(row.email), expiresInMinutes: ADMIN_CODE_MINUTES });
      return;
    }

    await finishSignIn(req, res, row);
  });

  /** Step 2: the code from the email. */
  router.post('/login/verify', limiter, async (req, res) => {
    const body = verifyBody.parse(req.body ?? {});
    const { rows } = await withTables('09-email-verification.sql', 'Admin sign-in codes', () =>
      db.query<AdminRow & { code_id: string; code_hash: string; attempts: number; usable: boolean }>(
        `SELECT a.id, a.email, a.full_name, a.role, a.status, a.password_hash, a.last_login_at,
                c.id AS code_id, c.code_hash, c.attempts, (c.used_at IS NULL AND c.expires_at > now()) AS usable
           FROM admin_login_codes c JOIN admin_users a ON a.id = c.admin_id WHERE c.id = $1`,
        [body.challengeId],
      ),
    );
    const row = rows[0];
    if (!row || !row.usable || row.status !== 'active') throw invalidCode();
    if (row.attempts >= MAX_CODE_ATTEMPTS) {
      throw new ApiError(400, 'login_code_locked', 'Too many wrong tries. Please sign in again to get a new code.');
    }
    if (!sameHash(row.code_hash, hashCode(row.code_id, body.code))) {
      await db.query(`UPDATE admin_login_codes SET attempts = attempts + 1 WHERE id = $1`, [row.code_id]);
      await recordAudit(db, req, { admin: { id: row.id, email: row.email }, action: 'admin.login', result: 'failure', details: { reason: 'wrong_code' } });
      throw invalidCode();
    }
    await db.query(`UPDATE admin_login_codes SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [row.id]);
    await finishSignIn(req, res, row);
  });

  async function finishSignIn(req: Request, res: Response, row: AdminRow) {
    const previousLogin = isoOrNull(row.last_login_at);
    await db.transaction(async (tx) => {
      await startAdminSession(config, tx, res, row.id, req.get('user-agent'));
      await tx.query(`UPDATE admin_users SET last_login_at = now() WHERE id = $1`, [row.id]);
    });
    await recordAudit(db, req, { admin: { id: row.id, email: row.email }, action: 'admin.login', result: 'success' });
    res.json({ admin: toAdmin(row, previousLogin) });
  }

  /**
   * Forgot password, step 1: a 6-digit code is emailed to the admin's address.
   * The answer is the same whether or not the email belongs to an active
   * admin, so it can't be used to find admin accounts. A disabled admin gets
   * no code: only a super administrator can turn their account back on.
   */
  router.post('/password-reset', resetLimiter, async (req, res) => {
    if (!mailer.configured) {
      throw new ApiError(501, 'email_not_configured', 'Email is not set up on this server, so a super administrator has to reset your password.');
    }
    const body = resetRequestBody.parse(req.body ?? {});
    const { rows } = await db.query<{ id: string; email: string; full_name: string; status: string }>(
      `SELECT id, email, full_name, status FROM admin_users WHERE lower(email) = $1`,
      [body.email],
    );
    const row = rows[0];
    if (row && row.status === 'active') {
      const id = randomUUID();
      const code = newCode();
      await withResetTables(() =>
        db.transaction(async (tx) => {
          await tx.query(`UPDATE admin_password_resets SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [row.id]);
          await tx.query(
            `INSERT INTO admin_password_resets (id, admin_id, code_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
            [id, row.id, hashCode(id, code), ADMIN_RESET_MINUTES],
          );
        }),
      );
      const content = brandedEmail({
        heading: 'Reset your Carevia admin password',
        paragraphs: [
          `Hello ${row.full_name},`,
          `Enter this code on the admin sign-in page to choose a new password. It works once and expires in ${ADMIN_RESET_MINUTES} minutes.`,
          'If you didn’t ask for this, ignore this email: your password stays the same.',
        ],
        highlight: { label: 'Your reset code', value: code },
      });
      sendInBackground(mailer, { to: row.email, subject: `${code} is your Carevia admin reset code`, ...content }, 'Admin password reset');
      await recordAudit(db, req, { admin: { id: row.id, email: row.email }, action: 'admin.password_reset_request', result: 'success' });
    }
    res.status(202).json({ ok: true, expiresInMinutes: ADMIN_RESET_MINUTES });
  });

  /** Forgot password, step 2: the code and a new password. Every session of that admin ends. */
  router.post('/password-reset/confirm', resetLimiter, async (req, res) => {
    const body = resetConfirmBody.parse(req.body ?? {});
    const { rows } = await withResetTables(() =>
      db.query<{ admin_id: string; email: string; full_name: string; status: string; code_id: string; code_hash: string; attempts: number }>(
        `SELECT a.id AS admin_id, a.email, a.full_name, a.status, r.id AS code_id, r.code_hash, r.attempts
           FROM admin_password_resets r JOIN admin_users a ON a.id = r.admin_id
          WHERE lower(a.email) = $1 AND r.used_at IS NULL AND r.expires_at > now()
          ORDER BY r.created_at DESC LIMIT 1`,
        [body.email],
      ),
    );
    const row = rows[0];
    if (!row || row.status !== 'active') throw invalidResetCode();
    if (row.attempts >= MAX_CODE_ATTEMPTS) throw new ApiError(400, 'reset_code_locked', 'Too many wrong tries. Please ask for a new code.');
    if (!sameHash(row.code_hash, hashCode(row.code_id, body.code))) {
      await db.query(`UPDATE admin_password_resets SET attempts = attempts + 1 WHERE id = $1`, [row.code_id]);
      await recordAudit(db, req, { admin: { id: row.admin_id, email: row.email }, action: 'admin.password_reset', result: 'failure', details: { reason: 'wrong_code' } });
      throw invalidResetCode();
    }
    if (body.newPassword.trim().toLowerCase() === row.email.toLowerCase()) {
      throw new ApiError(400, 'weak_password', 'Your password can’t be your email address.');
    }
    const hash = await bcrypt.hash(body.newPassword, 12);
    const ended = await db.transaction(async (tx) => {
      await tx.query(`UPDATE admin_password_resets SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [row.admin_id]);
      await tx.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`, [row.admin_id, hash]);
      const r = await tx.query(`UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL RETURNING id`, [row.admin_id]);
      return r.rows.length;
    });
    await recordAudit(db, req, { admin: { id: row.admin_id, email: row.email }, action: 'admin.password_reset', result: 'success', details: { sessionsEnded: ended } });
    await notifyPasswordChanged(db, mailer, config, { kind: 'admin', id: row.admin_id, email: row.email, name: row.full_name }, true);
    res.json({ ok: true });
  });

  router.post('/logout', auth, async (req, res) => {
    const admin = currentAdmin(req);
    await db.query(`UPDATE admin_sessions SET revoked_at = now() WHERE id = $1`, [admin.sessionId]);
    await recordAudit(db, req, { admin, action: 'admin.logout', result: 'success' });
    clearAdminCookie(config, res);
    res.status(204).end();
  });

  /** Who is signed in. `lastLoginAt` is the sign-in before this one, so the admin can spot one they don't recognise. */
  router.get('/me', auth, async (req, res) => {
    const admin = currentAdmin(req);
    const { rows } = await db.query<{ created_at: unknown }>(
      `SELECT created_at FROM admin_sessions
        WHERE admin_id = $1 AND id <> $2 ORDER BY created_at DESC LIMIT 1`,
      [admin.id, admin.sessionId],
    );
    res.json({ admin: toAdmin({ id: admin.id, email: admin.email, full_name: admin.fullName, role: admin.role }, isoOrNull(rows[0]?.created_at)) });
  });

  return router;
}

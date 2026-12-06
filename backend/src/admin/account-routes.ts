import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import type { Mailer } from '../email.js';
import { iso, isoOrNull } from '../db.js';
import { ApiError } from '../http/errors.js';
import { rateLimit } from '../http/rate-limit.js';
import { notifyPasswordChanged } from '../password-undo.js';
import { recordAudit } from './audit.js';
import { adminSettings, currentAdmin } from './session.js';

/**
 * The signed-in administrator's own account (Module 14).
 *
 *   PATCH /admin/account/profile                  change your display name
 *   POST  /admin/account/password                 change your password (signs out your other sessions)
 *   GET   /admin/account/sessions                 where you are signed in
 *   POST  /admin/account/sessions/revoke-others   sign out everywhere else
 *
 * An admin can only ever change their own account here; email and role are
 * not editable from the dashboard. Every change is audited (never the
 * password itself).
 */

export const MIN_ADMIN_PASSWORD = 12;

const profileBody = z.object({ fullName: z.string().trim().min(2, 'Enter at least 2 characters').max(120) });

const passwordBody = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(MIN_ADMIN_PASSWORD, `Use at least ${MIN_ADMIN_PASSWORD} characters`).max(200),
});

export function adminAccountRoutes(config: Config, db: Db, mailer: Mailer): Router {
  const router = Router();
  // Guessing the current password through this form is as slow as at sign-in.
  const passwordLimiter = rateLimit({ windowMs: 15 * 60_000, max: 10 });

  router.patch('/profile', async (req, res) => {
    const admin = currentAdmin(req);
    const { fullName } = profileBody.parse(req.body);
    await db.query(`UPDATE admin_users SET full_name = $2, updated_at = now() WHERE id = $1`, [admin.id, fullName]);
    if (fullName !== admin.fullName) {
      await recordAudit(db, req, { admin, action: 'admin.profile_update', target: { type: 'admin', id: admin.id, label: admin.email }, result: 'success', details: { from: admin.fullName, to: fullName } });
    }
    res.json({ admin: { id: admin.id, email: admin.email, fullName, role: admin.role } });
  });

  router.post('/password', passwordLimiter, async (req, res) => {
    const admin = currentAdmin(req);
    const body = passwordBody.parse(req.body);
    const { rows } = await db.query<{ password_hash: string }>(`SELECT password_hash FROM admin_users WHERE id = $1`, [admin.id]);
    const ok = rows[0] ? await bcrypt.compare(body.currentPassword, rows[0].password_hash) : false;
    if (!ok) {
      await recordAudit(db, req, { admin, action: 'admin.password_change', result: 'failure', details: { reason: 'wrong_current_password' } });
      // 400, not 401: a mistyped password must not sign the admin out.
      throw new ApiError(400, 'wrong_password', 'Your current password is not correct.');
    }
    if (body.newPassword === body.currentPassword) {
      throw new ApiError(400, 'same_password', 'Choose a password different from your current one.');
    }
    if (body.newPassword.trim().toLowerCase() === admin.email.toLowerCase()) {
      throw new ApiError(400, 'weak_password', 'Your password can’t be your email address.');
    }

    const hash = await bcrypt.hash(body.newPassword, 12);
    const ended = await db.transaction(async (tx) => {
      await tx.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`, [admin.id, hash]);
      // Anyone signed in with the old password elsewhere is signed out.
      const r = await tx.query(`UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND id <> $2 AND revoked_at IS NULL RETURNING id`, [admin.id, admin.sessionId]);
      return r.rows.length;
    });
    await recordAudit(db, req, { admin, action: 'admin.password_change', result: 'success', details: { otherSessionsEnded: ended } });
    // The owner is told by email, with a "This wasn't me" link.
    await notifyPasswordChanged(db, mailer, config, { kind: 'admin', id: admin.id, email: admin.email, name: admin.fullName }, false);
    res.json({ otherSessionsEnded: ended });
  });

  router.get('/sessions', async (req, res) => {
    const admin = currentAdmin(req);
    const { idleMinutes } = adminSettings(config);
    const { rows } = await db.query<{ id: string; created_at: unknown; last_seen_at: unknown; expires_at: unknown; user_agent: string | null }>(
      `SELECT id, created_at, last_seen_at, expires_at, user_agent
         FROM admin_sessions
        WHERE admin_id = $1 AND revoked_at IS NULL AND expires_at > now()
          AND last_seen_at > now() - make_interval(mins => $2)
        ORDER BY (id = $3) DESC, last_seen_at DESC`,
      [admin.id, idleMinutes, admin.sessionId],
    );
    const { rows: pw } = await db.query<{ password_changed_at: unknown }>(`SELECT password_changed_at FROM admin_users WHERE id = $1`, [admin.id]);
    res.json({
      passwordChangedAt: isoOrNull(pw[0]?.password_changed_at),
      sessions: rows.map((s) => ({
        // The row id, not the token: it can't be used to sign in.
        id: s.id,
        current: s.id === admin.sessionId,
        signedInAt: iso(s.created_at),
        lastActiveAt: iso(s.last_seen_at),
        expiresAt: iso(s.expires_at),
        userAgent: s.user_agent,
      })),
    });
  });

  router.post('/sessions/revoke-others', async (req, res) => {
    const admin = currentAdmin(req);
    const r = await db.query(`UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND id <> $2 AND revoked_at IS NULL RETURNING id`, [admin.id, admin.sessionId]);
    await recordAudit(db, req, { admin, action: 'admin.sessions_revoke', result: 'success', details: { sessionsEnded: r.rows.length } });
    res.json({ sessionsEnded: r.rows.length });
  });

  return router;
}

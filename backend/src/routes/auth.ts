import { randomUUID } from 'node:crypto';

import bcrypt from 'bcryptjs';
import { Router } from 'express';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { isValidTimeZone } from '../domain/zoned-time.js';
import { currentUser, requireAuth, signToken } from '../http/auth.js';
import { ApiError, conflict } from '../http/errors.js';
import { rateLimit } from '../http/rate-limit.js';
import { loginBody, registerBody } from '../http/schemas.js';

const BCRYPT_ROUNDS = 12;
/** Compared against when the email is unknown, so both cases take the same time. */
const DUMMY_HASH = bcrypt.hashSync('carevia-timing-equaliser', BCRYPT_ROUNDS);

const toUser = (r: { id: string; full_name: string; email: string; phone: string }) => ({
  id: r.id,
  fullName: r.full_name,
  email: r.email,
  phone: r.phone,
});

const zoneOrUtc = (tz: string | undefined) => (tz && isValidTimeZone(tz) ? tz : 'UTC');

/**
 * Accounts and sessions.
 * POST /auth/register, POST /auth/login, GET /auth/me, POST /auth/logout,
 * POST /auth/password-reset (not available yet: no email service).
 */
export function authRoutes(config: Config, db: Db): Router {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });

  async function startSession(userId: string) {
    const sessionId = randomUUID();
    await db.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
      sessionId,
      userId,
      config.SESSION_DAYS,
    ]);
    return signToken(config, userId, sessionId);
  }

  router.post('/register', limiter, async (req, res) => {
    const body = registerBody.parse(req.body);
    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    const id = randomUUID();
    try {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (id, email, password_hash, full_name, phone, time_zone) VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, body.email, passwordHash, body.fullName, body.phone, zoneOrUtc(body.timeZone)],
        );
        await tx.query(`INSERT INTO profiles (user_id) VALUES ($1)`, [id]);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('An account with this email already exists. Try signing in instead.', 'email_in_use');
      }
      throw error;
    }
    const token = await startSession(id);
    res.status(201).json({ token, user: { id, fullName: body.fullName, email: body.email, phone: body.phone } });
  });

  router.post('/login', limiter, async (req, res) => {
    const body = loginBody.parse(req.body);
    const { rows } = await db.query<{ id: string; full_name: string; email: string; phone: string; password_hash: string }>(
      `SELECT id, full_name, email, phone, password_hash FROM users WHERE lower(email) = $1`,
      [body.email],
    );
    const row = rows[0];
    const ok = await bcrypt.compare(body.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) {
      // Same message whether the email exists or not.
      throw new ApiError(401, 'invalid_credentials', 'The email or password is not correct.');
    }
    if (body.timeZone && isValidTimeZone(body.timeZone)) {
      await db.query(`UPDATE users SET time_zone = $2 WHERE id = $1`, [row.id, body.timeZone]);
    }
    const token = await startSession(row.id);
    res.json({ token, user: toUser(row) });
  });

  router.get('/me', requireAuth(config, db), (req, res) => {
    const user = currentUser(req);
    res.json({ user: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone } });
  });

  router.post('/logout', requireAuth(config, db), async (req, res) => {
    await db.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1`, [currentUser(req).sessionId]);
    res.status(204).end();
  });

  router.post('/password-reset', limiter, (_req, _res) => {
    // Honest: Carevia has no email service yet, so it cannot send reset links.
    throw new ApiError(
      501,
      'password_reset_unavailable',
      'Password reset by email is not available yet. Please contact the Carevia team for help with your account.',
    );
  });

  return router;
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505';
}

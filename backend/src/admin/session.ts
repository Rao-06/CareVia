import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { Request, RequestHandler, Response } from 'express';

import type { Config } from '../config.js';
import type { Db, Queryable } from '../db.js';
import { ApiError } from '../http/errors.js';

/**
 * Admin sign-in sessions, completely separate from patient sign-in:
 *
 * - Patients use a JWT in the Authorization header. Admins use a random,
 *   opaque token in an HttpOnly cookie that page scripts cannot read. A
 *   patient token is never looked at by the admin routes, so it can't grant
 *   admin access, and an admin cookie means nothing to the patient routes.
 * - Only the SHA-256 hash of the token is stored.
 * - A session ends after ADMIN_SESSION_HOURS (default 8), after
 *   ADMIN_IDLE_MINUTES without activity (default 30), on sign-out, or when
 *   the admin account is disabled.
 * - The cookie is SameSite=Strict, and every admin request that changes
 *   something must carry the X-Carevia-Admin header, which a page on another
 *   site cannot add without the browser asking this server first (CSRF).
 */

export type AdminRole = 'super_admin' | 'admin';

export interface AuthedAdmin {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AuthedAdmin;
  }
}

export const CSRF_HEADER = 'x-carevia-admin';
const DEFAULT_SESSION_HOURS = 8;
const DEFAULT_IDLE_MINUTES = 30;
/** Don't write last_seen_at on every request: once a minute is precise enough. */
const TOUCH_AFTER_MS = 60_000;

export const adminSettings = (config: Config) => ({
  sessionHours: config.ADMIN_SESSION_HOURS ?? DEFAULT_SESSION_HOURS,
  idleMinutes: config.ADMIN_IDLE_MINUTES ?? DEFAULT_IDLE_MINUTES,
  secureCookie: config.ADMIN_COOKIE_SECURE ?? process.env.NODE_ENV === 'production',
});

/** The "__Host-" prefix makes browsers refuse the cookie unless it is Secure, Path=/ and has no Domain. */
export const cookieName = (config: Config) => (adminSettings(config).secureCookie ? '__Host-carevia_admin' : 'carevia_admin');

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const signedOut = () => new ApiError(401, 'admin_unauthorized', 'Please sign in to the admin dashboard.');

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function cookieAttributes(config: Config, maxAgeSeconds: number): string {
  const secure = adminSettings(config).secureCookie ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secure}`;
}

/** Starts a session for an admin who has just proved their password. Returns nothing the browser can read. */
export async function startAdminSession(config: Config, db: Queryable, res: Response, adminId: string, userAgent: string | undefined) {
  const token = randomBytes(32).toString('base64url');
  const { sessionHours } = adminSettings(config);
  await db.query(
    `INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5)`,
    [randomUUID(), adminId, hashToken(token), sessionHours, userAgent?.slice(0, 300) ?? null],
  );
  res.append('Set-Cookie', `${cookieName(config)}=${token}; ${cookieAttributes(config, sessionHours * 3600)}`);
}

export function clearAdminCookie(config: Config, res: Response) {
  res.append('Set-Cookie', `${cookieName(config)}=; ${cookieAttributes(config, 0)}`);
}

/** Refuses state-changing requests that lack the admin header (CSRF protection). */
export const requireCsrfHeader: RequestHandler = (req, _res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.get(CSRF_HEADER) !== '1') {
    throw new ApiError(403, 'csrf_failed', 'This request was blocked for your security. Reload the page and try again.');
  }
  next();
};

/** Requires a valid, active admin session cookie. Sets req.admin. */
export function requireAdmin(config: Config, db: Db): RequestHandler {
  const { idleMinutes } = adminSettings(config);
  return async (req, res, next) => {
    const token = readCookie(req, cookieName(config));
    if (!token || token.length > 100) throw signedOut();

    const { rows } = await db.query<{
      session_id: string;
      last_seen_at: Date | string;
      id: string;
      email: string;
      full_name: string;
      role: AdminRole;
    }>(
      `SELECT s.id AS session_id, s.last_seen_at, a.id, a.email, a.full_name, a.role
         FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id
        WHERE s.token_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > now()
          AND s.last_seen_at > now() - make_interval(mins => $2)
          AND a.status = 'active'`,
      [hashToken(token), idleMinutes],
    );
    const row = rows[0];
    if (!row) {
      clearAdminCookie(config, res);
      throw signedOut();
    }

    if (Date.now() - new Date(row.last_seen_at).getTime() > TOUCH_AFTER_MS) {
      await db.query(`UPDATE admin_sessions SET last_seen_at = now() WHERE id = $1`, [row.session_id]);
    }

    req.admin = { id: row.id, email: row.email, fullName: row.full_name, role: row.role, sessionId: row.session_id };
    next();
  };
}

/** For handlers behind requireAdmin. */
export function currentAdmin(req: { admin?: AuthedAdmin }): AuthedAdmin {
  if (!req.admin) throw signedOut();
  return req.admin;
}

/** Limits a route to certain roles, e.g. requireRole('super_admin') for plan settings. Use after requireAdmin. */
export function requireRole(...roles: AdminRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(currentAdmin(req).role)) {
      throw new ApiError(403, 'admin_forbidden', 'Your administrator role does not allow this action.');
    }
    next();
  };
}

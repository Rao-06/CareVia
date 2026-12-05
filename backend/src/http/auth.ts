import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';

import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { isValidTimeZone } from '../domain/zoned-time.js';
import { ApiError } from './errors.js';

/** The signed-in person, attached to every authenticated request. */
export interface AuthedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  timeZone: string;
  /** 'caregiver' accounts help someone else: no plans, no inviting caregivers. */
  accountType: AccountType;
  sessionId: string;
}

export type AccountType = 'patient' | 'caregiver';

/**
 * The account type, read so that it also works on a database without
 * db/10-caregiver-accounts.sql (every account is then a patient).
 */
export const ACCOUNT_TYPE_SQL = `COALESCE(to_jsonb(u) ->> 'account_type', 'patient')`;

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthedUser;
  }
}

interface TokenPayload {
  sub: string;
  sid: string;
}

const unauthorized = () => new ApiError(401, 'unauthorized', 'Please sign in again.');

export function signToken(config: Config, userId: string, sessionId: string): string {
  return jwt.sign({ sid: sessionId } satisfies Omit<TokenPayload, 'sub'>, config.JWT_SECRET, {
    subject: userId,
    expiresIn: `${config.SESSION_DAYS}d`,
    algorithm: 'HS256',
  });
}

/**
 * Requires a valid "Authorization: Bearer <token>" header. The token must be
 * correctly signed, unexpired, and its session must not have been signed out.
 */
export function requireAuth(config: Config, db: Db): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match?.[1]) throw unauthorized();

    let payload: TokenPayload;
    try {
      const decoded = jwt.verify(match[1], config.JWT_SECRET, { algorithms: ['HS256'] });
      if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || typeof decoded.sid !== 'string') throw unauthorized();
      payload = { sub: decoded.sub, sid: decoded.sid };
    } catch {
      throw unauthorized();
    }

    const { rows } = await db.query<{ id: string; email: string; full_name: string; phone: string; time_zone: string; account_type: AccountType }>(
      `SELECT u.id, u.email, u.full_name, u.phone, u.time_zone, ${ACCOUNT_TYPE_SQL} AS account_type
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()
          AND u.status = 'active'`, // a deactivated or deleted account is signed out everywhere
      [payload.sid, payload.sub],
    );
    const row = rows[0];
    if (!row) throw unauthorized();

    // Keep the patient's time zone current (e.g. after travelling), so a
    // caregiver sees the same "today" as the patient's own phone.
    const zone = req.get('x-time-zone');
    if (zone && zone !== row.time_zone && zone.length <= 64 && isValidTimeZone(zone)) {
      await db.query(`UPDATE users SET time_zone = $2 WHERE id = $1`, [row.id, zone]);
      row.time_zone = zone;
    }

    req.user = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      timeZone: row.time_zone,
      accountType: row.account_type,
      sessionId: payload.sid,
    };
    next();
  };
}

/** For handlers behind requireAuth. */
export function currentUser(req: { user?: AuthedUser }): AuthedUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

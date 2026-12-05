import type { RequestHandler } from 'express';

import { ApiError } from './errors.js';

/**
 * Small in-memory limiter: counts hits per key in a time window and refuses
 * with 429 past `max`. Used for the sign-in endpoints (per client address, to
 * slow down password guessing) and for AI prescription reading (per account,
 * because every reading costs money). With several server instances this
 * would move to a shared store.
 */
export function createLimiter({ windowMs, max, message }: { windowMs: number; max: number; message?: string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    /** Counts one hit for `key`; throws 429 when the limit is passed. */
    hit(key: string): void {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
      } else {
        entry.count += 1;
        if (entry.count > max) {
          throw new ApiError(429, 'too_many_attempts', message ?? 'Too many attempts. Please wait a few minutes and try again.');
        }
      }
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
    },
  };
}

/** Middleware form, keyed by the client address. */
export function rateLimit(options: { windowMs: number; max: number }): RequestHandler {
  const limiter = createLimiter(options);
  return (req, _res, next) => {
    limiter.hit(req.ip ?? 'unknown');
    next();
  };
}

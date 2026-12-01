import type { RequestHandler } from 'express';

import { ApiError } from './errors.js';

/**
 * Small in-memory limiter for the sign-in endpoints, to slow down password
 * guessing. Counts attempts per client address. (With several server
 * instances this would move to a shared store.)
 */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, _res, next) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      entry.count += 1;
      if (entry.count > max) {
        throw new ApiError(429, 'too_many_attempts', 'Too many attempts. Please wait a few minutes and try again.');
      }
    }
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    next();
  };
}

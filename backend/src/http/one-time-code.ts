import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import { ApiError } from './errors.js';

/**
 * 6-digit codes sent by email (password reset, email verification, admin
 * sign-in). A code is stored only as a hash, salted with its row's id.
 */
export const MAX_CODE_ATTEMPTS = 5;

export const sixDigitCode = z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits.');

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const hashCode = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');

export const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Tables added by a db/*.sql file that may not have been run yet: answer
 * with a clear message instead of a generic error.
 */
export async function withTables<T>(file: string, feature: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error.code === '42P01' || error.code === '42703')) {
      throw new ApiError(503, 'database_update_needed', `${feature} needs a database update (db/${file}). Please contact the Carevia team.`);
    }
    throw error;
  }
}

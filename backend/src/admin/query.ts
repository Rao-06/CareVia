import { z } from 'zod';

import type { Queryable } from '../db.js';
import { isValidTimeZone } from '../domain/zoned-time.js';
import { isoDate } from '../http/schemas.js';

/**
 * Shared admin query parameters: date ranges, time zone and chart buckets.
 * Ranges are calendar dates (both ends included) in the administrator's time
 * zone, so "today" on the dashboard is the admin's today.
 */

export const MAX_RANGE_DAYS = 3 * 366;
export type Granularity = 'day' | 'week' | 'month' | 'year';

export const timeZoneParam = z
  .string()
  .max(64)
  .refine(isValidTimeZone, 'Unknown time zone')
  .default('UTC');

const DAY_MS = 86_400_000;
export const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;

export function suggestGranularity(days: number): Granularity {
  if (days <= 62) return 'day';
  if (days <= 26 * 7) return 'week';
  return 'month';
}

export const rangeQuery = z
  .object({
    from: isoDate,
    to: isoDate,
    tz: timeZoneParam,
    granularity: z.enum(['day', 'week', 'month', 'year']).optional(),
  })
  .refine((q) => q.from <= q.to, { message: 'The start date must be on or before the end date', path: ['from'] })
  .refine((q) => dayCount(q.from, q.to) <= MAX_RANGE_DAYS, { message: 'The range is too long', path: ['to'] })
  .transform((q) => ({ ...q, granularity: q.granularity ?? suggestGranularity(dayCount(q.from, q.to)) }));

export type RangeQuery = z.infer<typeof rangeQuery>;

/** The range of the same length just before this one, for "vs previous period". */
export function previousRange(r: { from: string; to: string }): { from: string; to: string } {
  const days = dayCount(r.from, r.to);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const to = Date.parse(r.from) - DAY_MS;
  return { from: iso(to - (days - 1) * DAY_MS), to: iso(to) };
}

export interface BucketPoint {
  /** First day of the bucket, 'YYYY-MM-DD'. */
  bucket: string;
  count: number;
}

/**
 * Counts events per bucket (day/week/month/year) across the range, with
 * empty buckets filled in as 0 so charts have no gaps.
 *
 * `sourceSql` must select one timestamptz column named `at`; it may use
 * parameters from $5 onwards, given in `extraParams`. Weeks start on Monday.
 */
export async function countByBucket(db: Queryable, range: RangeQuery, sourceSql: string, extraParams: unknown[] = []): Promise<BucketPoint[]> {
  const { rows } = await db.query<{ bucket: string; n: number }>(
    `WITH buckets AS (
       SELECT generate_series(date_trunc($1, $2::date::timestamp), $3::date::timestamp, ('1 ' || $1)::interval)::date AS bucket
     ),
     src AS (${sourceSql})
     SELECT to_char(b.bucket, 'YYYY-MM-DD') AS bucket, count(src.at)::int AS n
       FROM buckets b
       LEFT JOIN src
         ON date_trunc($1, src.at AT TIME ZONE $4)::date = b.bucket
        AND (src.at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
      GROUP BY b.bucket
      ORDER BY b.bucket`,
    [range.granularity, range.from, range.to, range.tz, ...extraParams],
  );
  return rows.map((r) => ({ bucket: r.bucket, count: Number(r.n) }));
}

/** SQL condition: timestamptz expression `col` falls inside the range ($from, $to, $tz given as parameter numbers). */
export const inRange = (col: string, from: number, to: number, tz: number) => `(${col} AT TIME ZONE $${tz})::date BETWEEN $${from}::date AND $${to}::date`;

export interface SumPoint {
  bucket: string;
  /** Sum of `value` in the bucket (0 when empty). */
  total: number;
  count: number;
}

/**
 * Like countByBucket, but also adds up a numeric column. `sourceSql` selects
 * `at` (timestamptz) and `value` (number); parameters from $5 onwards.
 */
export async function sumByBucket(db: Queryable, range: RangeQuery, sourceSql: string, extraParams: unknown[] = []): Promise<SumPoint[]> {
  const { rows } = await db.query<{ bucket: string; total: string | number; n: number }>(
    `WITH buckets AS (
       SELECT generate_series(date_trunc($1, $2::date::timestamp), $3::date::timestamp, ('1 ' || $1)::interval)::date AS bucket
     ),
     src AS (${sourceSql})
     SELECT to_char(b.bucket, 'YYYY-MM-DD') AS bucket, coalesce(sum(src.value), 0) AS total, count(src.at)::int AS n
       FROM buckets b
       LEFT JOIN src
         ON date_trunc($1, src.at AT TIME ZONE $4)::date = b.bucket
        AND (src.at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
      GROUP BY b.bucket
      ORDER BY b.bucket`,
    [range.granularity, range.from, range.to, range.tz, ...extraParams],
  );
  return rows.map((r) => ({ bucket: r.bucket, total: Number(r.total), count: Number(r.n) }));
}

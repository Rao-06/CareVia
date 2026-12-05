import { Router } from 'express';

import type { Db, Queryable } from '../db.js';
import { countByBucket, inRange, previousRange, rangeQuery, sumByBucket } from './query.js';
import { premiumCurrency } from './subscriptions-routes.js';

/**
 * GET /admin/sales?from&to&tz[&granularity]  (Module 10)
 *
 * Sales and revenue from VERIFIED payments only: payments an administrator
 * checked and recorded, and has not voided. Nothing is estimated from plan
 * prices or subscriber counts. A payment counts on the day it was received
 * (`paid_on`); new subscriptions and renewals count on the day Premium was
 * given.
 *
 * Revenue is reported in the Premium plan's currency. Payments in any other
 * currency (possible only if the plan's currency was changed) are listed
 * separately, never converted.
 */

export interface SalesSummary {
  currency: string;
  revenueMinor: number;
  previousRevenueMinor: number;
  payments: number;
  previousPayments: number;
  averageMinor: number | null;
  otherCurrencies: { currency: string; amountMinor: number; payments: number }[];
}

/** Revenue and payment counts for a range, plus the previous range of the same length. */
export async function salesSummary(db: Queryable, range: { from: string; to: string }): Promise<SalesSummary> {
  const prev = previousRange(range);
  const currency = await premiumCurrency(db);
  const { rows } = await db.query<{ currency: string; cur: string; cur_n: number; prev: string; prev_n: number }>(
    `SELECT currency,
            coalesce(sum(amount_minor) FILTER (WHERE paid_on BETWEEN $1::date AND $2::date), 0) AS cur,
            count(*) FILTER (WHERE paid_on BETWEEN $1::date AND $2::date)::int                  AS cur_n,
            coalesce(sum(amount_minor) FILTER (WHERE paid_on BETWEEN $3::date AND $4::date), 0) AS prev,
            count(*) FILTER (WHERE paid_on BETWEEN $3::date AND $4::date)::int                  AS prev_n
       FROM subscription_payments
      WHERE status = 'verified'
      GROUP BY currency`,
    [range.from, range.to, prev.from, prev.to],
  );
  const main = rows.find((r) => r.currency === currency);
  const revenue = Number(main?.cur ?? 0);
  const payments = main?.cur_n ?? 0;
  return {
    currency,
    revenueMinor: revenue,
    previousRevenueMinor: Number(main?.prev ?? 0),
    payments,
    previousPayments: main?.prev_n ?? 0,
    averageMinor: payments ? Math.round(revenue / payments) : null,
    otherCurrencies: rows
      .filter((r) => r.currency !== currency && r.cur_n > 0)
      .map((r) => ({ currency: r.currency, amountMinor: Number(r.cur), payments: r.cur_n })),
  };
}

/** paid_on is a date; as a time it is midnight in the admin's time zone ($4). */
const PAYMENTS_SOURCE = `SELECT (paid_on::timestamp AT TIME ZONE $4) AS at, amount_minor AS value
                           FROM subscription_payments WHERE status = 'verified' AND currency = $5`;

export function adminSalesRoutes(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const range = rangeQuery.parse(req.query);
    const prev = previousRange(range);
    const summary = await salesSummary(db, range);

    const [subs, methods, voided, revenueSeries, newSeries, renewalSeries] = await Promise.all([
      db.query<Record<string, number>>(
        `SELECT
           count(*) FILTER (WHERE action = 'activated' AND ${inRange('at', 1, 2, 3)})::int                              AS new_in_range,
           count(*) FILTER (WHERE action = 'activated' AND ${inRange('at', 4, 5, 3)})::int                              AS new_in_previous,
           count(*) FILTER (WHERE action = 'extended' AND ${inRange('at', 1, 2, 3)})::int                               AS renewals_in_range,
           count(*) FILTER (WHERE action = 'extended' AND ${inRange('at', 4, 5, 3)})::int                               AS renewals_in_previous,
           count(*) FILTER (WHERE action IN ('activated', 'extended') AND complimentary AND ${inRange('at', 1, 2, 3)})::int AS complimentary_in_range,
           count(*) FILTER (WHERE action = 'cancelled' AND ${inRange('at', 1, 2, 3)})::int                              AS cancelled_in_range
         FROM subscription_history`,
        [range.from, range.to, range.tz, prev.from, prev.to],
      ),
      db.query<{ method: string; n: number; total: string }>(
        `SELECT method, count(*)::int AS n, sum(amount_minor) AS total
           FROM subscription_payments
          WHERE status = 'verified' AND currency = $3 AND paid_on BETWEEN $1::date AND $2::date
          GROUP BY method ORDER BY sum(amount_minor) DESC`,
        [range.from, range.to, summary.currency],
      ),
      db.query<{ n: number; total: string }>(
        `SELECT count(*)::int AS n, coalesce(sum(amount_minor), 0) AS total
           FROM subscription_payments WHERE status = 'voided' AND currency = $3 AND paid_on BETWEEN $1::date AND $2::date`,
        [range.from, range.to, summary.currency],
      ),
      sumByBucket(db, range, PAYMENTS_SOURCE, [summary.currency]),
      countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'activated'`),
      countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'extended'`),
    ]);

    const s = subs.rows[0]!;
    res.json({
      range,
      ...summary,
      newSubscriptions: s.new_in_range,
      previousNewSubscriptions: s.new_in_previous,
      renewals: s.renewals_in_range,
      previousRenewals: s.renewals_in_previous,
      complimentary: s.complimentary_in_range,
      cancellations: s.cancelled_in_range,
      voided: { payments: voided.rows[0]!.n, amountMinor: Number(voided.rows[0]!.total) },
      byMethod: methods.rows.map((m) => ({ method: m.method, payments: m.n, amountMinor: Number(m.total) })),
      series: {
        revenue: revenueSeries.map((p) => ({ bucket: p.bucket, amountMinor: p.total, payments: p.count })),
        newSubscriptions: newSeries,
        renewals: renewalSeries,
      },
    });
  });

  return router;
}

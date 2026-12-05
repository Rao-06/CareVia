import { Router } from 'express';

import type { Db } from '../db.js';
import { planCondition, subscriptionStatusSql } from './plans.js';
import { countByBucket, inRange, previousRange, rangeQuery, sumByBucket } from './query.js';
import { salesSummary } from './sales-routes.js';

/**
 * GET /admin/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&tz=Area/City[&granularity=day|week|month|year]
 *
 * Platform totals and trends. PRIVACY: reads only `users` (account fields),
 * `sessions` (sign-in times), `care_links` (connection status and dates) and
 * the subscription and verified-payment tables. Never medicines,
 * prescriptions, schedules, dose records or health notes. Every figure is a
 * count or sum across accounts, never one person's activity.
 *
 * Revenue comes only from verified payments (see sales-routes.ts).
 */
export function adminDashboardRoutes(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const range = rangeQuery.parse(req.query);
    const prev = previousRange(range);

    const [accounts, plans, caregivers, registrations, caregiverAccounts, connections, subs, sales, premiumStarts, revenue] = await Promise.all([
      db.query<Record<string, number>>(
        `SELECT
           count(*) FILTER (WHERE status <> 'deleted')::int                         AS total,
           count(*) FILTER (WHERE status = 'active')::int                           AS active,
           count(*) FILTER (WHERE status = 'deactivated')::int                      AS deactivated,
           count(*) FILTER (WHERE ${inRange('created_at', 1, 2, 3)})::int           AS new_in_range,
           count(*) FILTER (WHERE ${inRange('created_at', 4, 5, 3)})::int           AS new_in_previous
         FROM users`,
        [range.from, range.to, range.tz, prev.from, prev.to],
      ),
      db.query<{ basic: number; premium: number }>(
        `SELECT count(*) FILTER (WHERE ${planCondition('basic')})::int   AS basic,
                count(*) FILTER (WHERE ${planCondition('premium')})::int AS premium
           FROM users u WHERE u.status <> 'deleted'`,
      ),
      db.query<Record<string, number>>(
        `SELECT
           (SELECT count(DISTINCT l.caregiver_user_id)::int
              FROM care_links l JOIN users c ON c.id = l.caregiver_user_id
             WHERE l.accepted_at IS NOT NULL AND c.status <> 'deleted')               AS accounts,
           count(*) FILTER (WHERE status = 'active')::int                            AS active_connections,
           count(*) FILTER (WHERE status = 'pending' AND invite_expires_at > now())::int AS pending_invites,
           count(*) FILTER (WHERE status IN ('revoked', 'left'))::int                AS ended_connections,
           count(*) FILTER (WHERE accepted_at IS NOT NULL AND ${inRange('accepted_at', 1, 2, 3)})::int AS new_in_range,
           count(*) FILTER (WHERE accepted_at IS NOT NULL AND ${inRange('accepted_at', 4, 5, 3)})::int AS new_in_previous
         FROM care_links`,
        [range.from, range.to, range.tz, prev.from, prev.to],
      ),
      countByBucket(db, range, `SELECT created_at AS at FROM users`),
      // A caregiver account "starts" when it first accepts an invitation.
      countByBucket(db, range, `SELECT min(accepted_at) AS at FROM care_links WHERE accepted_at IS NOT NULL GROUP BY caregiver_user_id`),
      countByBucket(db, range, `SELECT accepted_at AS at FROM care_links WHERE accepted_at IS NOT NULL`),
      db.query<{ active: number; expired: number; cancelled: number }>(
        `SELECT count(*) FILTER (WHERE st = 'active')::int AS active,
                count(*) FILTER (WHERE st = 'expired')::int AS expired,
                count(*) FILTER (WHERE st = 'cancelled')::int AS cancelled
           FROM (SELECT ${subscriptionStatusSql('s')} AS st FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted') x`,
      ),
      salesSummary(db, range),
      countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'activated'`),
      sumByBucket(
        db,
        range,
        `SELECT (paid_on::timestamp AT TIME ZONE $4) AS at, amount_minor AS value
           FROM subscription_payments WHERE status = 'verified' AND currency = (SELECT currency FROM plans WHERE code = 'premium')`,
      ),
    ]);

    const a = accounts.rows[0]!;
    const c = caregivers.rows[0]!;
    res.json({
      range,
      accounts: {
        total: a.total,
        active: a.active,
        deactivated: a.deactivated,
        newInRange: a.new_in_range,
        newInPreviousRange: a.new_in_previous,
      },
      plans: {
        basic: plans.rows[0]!.basic,
        premium: plans.rows[0]!.premium,
        subscriptionsAvailable: true,
        note: null,
      },
      subscriptions: {
        activePremium: subs.rows[0]!.active,
        expiredPremium: subs.rows[0]!.expired,
        cancelledPremium: subs.rows[0]!.cancelled,
        unavailableReason: null,
      },
      sales: {
        currency: sales.currency,
        subscriptionSales: sales.payments,
        previousSubscriptionSales: sales.previousPayments,
        verifiedRevenue: sales.revenueMinor,
        previousVerifiedRevenue: sales.previousRevenueMinor,
        unavailableReason: null,
      },
      caregivers: {
        accounts: c.accounts,
        activeConnections: c.active_connections,
        pendingInvites: c.pending_invites,
        endedConnections: c.ended_connections,
        newConnectionsInRange: c.new_in_range,
        newConnectionsInPreviousRange: c.new_in_previous,
      },
      series: {
        registrations: registrations,
        caregiverAccounts: caregiverAccounts,
        connections: connections,
        premiumStarts,
        revenue: revenue.map((p) => ({ bucket: p.bucket, amountMinor: p.total, payments: p.count })),
      },
    });
  });

  return router;
}

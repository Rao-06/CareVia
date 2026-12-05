import { randomUUID } from 'node:crypto';

import { Router, type Request } from 'express';
import { z } from 'zod';

import type { Db, Queryable } from '../db.js';
import { iso, isoOrNull } from '../db.js';
import { ApiError, conflict, notFound } from '../http/errors.js';
import { isoDate, uuidParam } from '../http/schemas.js';
import { isUniqueViolation } from '../routes/auth.js';
import { recordAudit } from './audit.js';
import { subscriptionStatusSql } from './plans.js';
import { currentAdmin, type AuthedAdmin } from './session.js';

/**
 * Premium subscriptions (Module 9). Payments are made outside the app and
 * checked by an administrator, who records them here.
 *
 *   GET  /admin/subscriptions                  everyone who has had Premium
 *   GET  /admin/subscriptions/:userId          one user: state, history, payments
 *   POST /admin/subscriptions/:userId/extend   add days: with a verified payment, or complimentary (with a reason)
 *   POST /admin/subscriptions/:userId/cancel   end Premium now (with a reason)
 *
 * Days are added to the current end date while Premium is running, and
 * counted from now when it has ended. The plan is always Premium, decided
 * here: nothing the browser sends can choose another plan.
 */

export const PAYMENT_METHODS = ['bank_transfer', 'jazzcash', 'easypaisa', 'card', 'cash', 'other'] as const;
export const MAX_EXTEND_DAYS = 730;
const MAX_AMOUNT_MINOR = 100_000_000_00;

type EffectiveStatus = 'active' | 'expired' | 'cancelled';

export interface PaymentRow {
  id: string;
  user_id: string;
  amount_minor: string | number;
  currency: string;
  method: (typeof PAYMENT_METHODS)[number];
  reference: string | null;
  paid_on: unknown;
  note: string | null;
  status: 'verified' | 'voided';
  verified_by_email: string;
  verified_at: unknown;
  voided_by_email: string | null;
  voided_at: unknown;
  void_reason: string | null;
  days: number | null;
  action: 'activated' | 'extended' | null;
}

/** paid_on is a calendar date: always 'YYYY-MM-DD', never shifted by time zones. */
export const dateOnly = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export const toPayment = (r: PaymentRow) => ({
  id: r.id,
  amountMinor: Number(r.amount_minor),
  currency: r.currency,
  method: r.method,
  reference: r.reference,
  paidOn: dateOnly(r.paid_on),
  note: r.note,
  status: r.status,
  verifiedBy: r.verified_by_email,
  verifiedAt: iso(r.verified_at),
  voidedBy: r.voided_by_email,
  voidedAt: isoOrNull(r.voided_at),
  voidReason: r.void_reason,
  /** Days of Premium this payment paid for, and whether it started or renewed it. */
  days: r.days,
  kind: r.action === 'activated' ? 'new' : r.action === 'extended' ? 'renewal' : null,
});

/** Payment columns plus the history entry it paid for. Payments aliased `p`; `extra` adds columns and joins. */
export const paymentSelect = (extra = { columns: '', joins: '' }) => `
  SELECT p.*, h.days, h.action${extra.columns ? `, ${extra.columns}` : ''}
    FROM subscription_payments p
    LEFT JOIN subscription_history h ON h.payment_id = p.id
    ${extra.joins}`;
export const PAYMENT_SELECT = paymentSelect();

interface SubRow {
  user_id: string;
  status: 'active' | 'cancelled';
  effective_status: EffectiveStatus;
  started_at: unknown;
  current_period_start: unknown;
  current_period_end: unknown;
  cancelled_at: unknown;
}

const daysLeft = (end: unknown) => Math.max(0, Math.ceil((new Date(iso(end)).getTime() - Date.now()) / 86_400_000));

const toSubscription = (r: SubRow) => ({
  status: r.effective_status,
  startedAt: iso(r.started_at),
  currentPeriodStart: iso(r.current_period_start),
  currentPeriodEnd: iso(r.current_period_end),
  cancelledAt: isoOrNull(r.cancelled_at),
  daysLeft: r.effective_status === 'active' ? daysLeft(r.current_period_end) : 0,
});

const extendBody = z
  .object({
    days: z.number().int().min(1).max(MAX_EXTEND_DAYS),
    payment: z
      .object({
        amountMinor: z.number().int().min(1).max(MAX_AMOUNT_MINOR),
        currency: z.string().regex(/^[A-Z]{3}$/),
        method: z.enum(PAYMENT_METHODS),
        reference: z.string().trim().max(80).optional().transform((v) => v || null),
        paidOn: isoDate,
      })
      .nullable(),
    /** Required for complimentary days (no payment); optional otherwise. */
    note: z.string().trim().max(300).optional().transform((v) => v || null),
  })
  .refine((b) => b.payment !== null || (b.note?.length ?? 0) >= 5, {
    message: 'Explain why these days are given without a payment',
    path: ['note'],
  });

const cancelBody = z.object({ reason: z.string().trim().min(5).max(300) });

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  status: 'active' | 'deactivated' | 'deleted';
}

async function loadUser(db: Queryable, rawId: string): Promise<UserRow> {
  const id = uuidParam.safeParse(rawId);
  if (!id.success) throw notFound('This user could not be found.');
  const { rows } = await db.query<UserRow>(`SELECT id, email, full_name, status FROM users WHERE id = $1`, [id.data]);
  if (!rows[0]) throw notFound('This user could not be found.');
  return rows[0];
}

const SUB_SELECT = `SELECT s.*, ${subscriptionStatusSql('s')} AS effective_status FROM subscriptions s`;

/** One user's subscription, its history and payments. */
export async function loadUserSubscription(db: Queryable, userId: string) {
  const [sub, history, payments] = await Promise.all([
    db.query<SubRow>(`${SUB_SELECT} WHERE s.user_id = $1`, [userId]),
    db.query<{
      id: string;
      action: 'activated' | 'extended' | 'cancelled';
      days: number | null;
      period_end_before: unknown;
      period_end_after: unknown;
      payment_id: string | null;
      complimentary: boolean;
      note: string | null;
      admin_email: string;
      at: unknown;
    }>(`SELECT * FROM subscription_history WHERE user_id = $1 ORDER BY at DESC, id DESC`, [userId]),
    db.query<PaymentRow>(`${PAYMENT_SELECT} WHERE p.user_id = $1 ORDER BY p.paid_on DESC, p.verified_at DESC`, [userId]),
  ]);
  return {
    subscription: sub.rows[0] ? toSubscription(sub.rows[0]) : null,
    history: history.rows.map((h) => ({
      id: String(h.id),
      action: h.action,
      days: h.days,
      periodEndBefore: isoOrNull(h.period_end_before),
      periodEndAfter: isoOrNull(h.period_end_after),
      paymentId: h.payment_id,
      complimentary: h.complimentary,
      note: h.note,
      admin: h.admin_email,
      at: iso(h.at),
    })),
    payments: payments.rows.map(toPayment),
  };
}

/** The Premium plan's currency: payments are recorded in it, so revenue adds up. */
export async function premiumCurrency(db: Queryable): Promise<string> {
  const { rows } = await db.query<{ currency: string }>(`SELECT currency FROM plans WHERE code = 'premium'`);
  return rows[0]?.currency ?? 'PKR';
}

export type ExtendInput = z.infer<typeof extendBody>;

/**
 * Adds Premium days inside a transaction: records the verified payment (if
 * any), moves the end date, writes the history and the audit entry. Used by
 * "extend" here and when an administrator approves a payment request sent
 * from the app, so both follow exactly the same rules.
 */
export async function applyExtension(
  tx: Queryable,
  req: Request,
  admin: AuthedAdmin,
  user: { id: string; email: string },
  body: ExtendInput,
): Promise<{ action: 'activated' | 'extended'; paymentId: string | null }> {
  const currency = await premiumCurrency(tx);
  // Lock the row, so two admins extending at once both count.
  const current = (await tx.query<SubRow>(`${SUB_SELECT} WHERE s.user_id = $1 FOR UPDATE`, [user.id])).rows[0];
  const running = current?.effective_status === 'active';

  let paymentId: string | null = null;
  if (body.payment) {
    paymentId = randomUUID();
    await tx.query(
      `INSERT INTO subscription_payments (id, user_id, amount_minor, currency, method, reference, paid_on, note, verified_by_admin_id, verified_by_email)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [paymentId, user.id, body.payment.amountMinor, currency, body.payment.method, body.payment.reference, body.payment.paidOn, body.note, admin.id, admin.email],
    );
  }

  // Running: add to the end date. Ended or new: start now.
  const { rows } = await tx.query<{ start: unknown; end: unknown }>(
    `SELECT CASE WHEN $1::boolean THEN $2::timestamptz ELSE now() END AS start,
            CASE WHEN $1::boolean THEN $3::timestamptz ELSE now() END + make_interval(days => $4) AS end`,
    [running, current?.current_period_start ?? null, current?.current_period_end ?? null, body.days],
  );
  const { start, end } = rows[0]!;
  if (current) {
    await tx.query(
      `UPDATE subscriptions SET status = 'active', current_period_start = $2, current_period_end = $3, cancelled_at = NULL, updated_at = now() WHERE user_id = $1`,
      [user.id, start, end],
    );
  } else {
    await tx.query(
      `INSERT INTO subscriptions (user_id, status, started_at, current_period_start, current_period_end) VALUES ($1, 'active', $2, $2, $3)`,
      [user.id, start, end],
    );
  }
  const action = running ? 'extended' : 'activated';
  await tx.query(
    `INSERT INTO subscription_history (user_id, action, days, period_end_before, period_end_after, payment_id, complimentary, note, admin_id, admin_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [user.id, action, body.days, current?.current_period_end ?? null, end, paymentId, body.payment === null, body.note, admin.id, admin.email],
  );
  await recordAudit(tx, req, {
    admin,
    action: `subscription.${action === 'activated' ? 'activate' : 'extend'}`,
    target: { type: 'user', id: user.id, label: user.email },
    result: 'success',
    details: {
      days: body.days,
      endsAt: iso(end),
      paymentId,
      amountMinor: body.payment?.amountMinor ?? null,
      currency: body.payment ? currency : null,
      complimentary: body.payment === null,
    },
  });
  return { action, paymentId };
}

const SORTS = {
  endsAt: 's.current_period_end',
  startedAt: 's.started_at',
  name: 'lower(u.full_name)',
  lastPayment: 'lp.last_paid_on',
} as const;

const listQuery = z.object({
  status: z.enum(['active', 'expired', 'cancelled']).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS]).default('endsAt'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((n) => [10, 20, 50, 100].includes(n), 'Page size must be 10, 20, 50 or 100')
    .default(20),
});

const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function adminSubscriptionsRoutes(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query);
    const params: unknown[] = [];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where: string[] = [];
    if (q.status) where.push(`${subscriptionStatusSql('s')} = ${add(q.status)}`);
    if (q.search) {
      const p = add(likePattern(q.search));
      where.push(`(u.full_name ILIKE ${p} ESCAPE '\\' OR u.email ILIKE ${p} ESCAPE '\\')`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const from = `
      FROM subscriptions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN LATERAL (
        SELECT max(paid_on) AS last_paid_on, count(*)::int AS payments,
               coalesce(sum(amount_minor), 0) AS paid_total
          FROM subscription_payments p WHERE p.user_id = s.user_id AND p.status = 'verified'
      ) lp ON TRUE`;
    const countParams = [...params];
    const limit = add(q.pageSize);
    const offset = add((q.page - 1) * q.pageSize);

    const [rows, total, counts, currency] = await Promise.all([
      db.query<SubRow & { full_name: string; email: string; account_status: string; last_paid_on: unknown; payments: number; paid_total: string }>(
        `SELECT s.*, ${subscriptionStatusSql('s')} AS effective_status, u.full_name, u.email, u.status AS account_status,
                lp.last_paid_on, lp.payments, lp.paid_total
           ${from} ${whereSql}
          ORDER BY ${SORTS[q.sort]} ${q.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, s.user_id
          LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      db.query<{ n: number }>(`SELECT count(*)::int AS n ${from} ${whereSql}`, countParams),
      db.query<{ status: EffectiveStatus; n: number }>(
        `SELECT ${subscriptionStatusSql('s')} AS status, count(*)::int AS n FROM subscriptions s GROUP BY 1`,
      ),
      premiumCurrency(db),
    ]);

    const byStatus = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]));
    res.json({
      items: rows.rows.map((r) => ({
        user: { id: r.user_id, fullName: r.full_name, email: r.email, status: r.account_status },
        ...toSubscription(r),
        lastPaidOn: r.last_paid_on ? dateOnly(r.last_paid_on) : null,
        payments: r.payments,
        paidTotalMinor: Number(r.paid_total),
      })),
      total: total.rows[0]!.n,
      page: q.page,
      pageSize: q.pageSize,
      counts: { active: byStatus.active ?? 0, expired: byStatus.expired ?? 0, cancelled: byStatus.cancelled ?? 0 },
      currency,
    });
  });

  router.get('/:userId', async (req, res) => {
    const user = await loadUser(db, String(req.params.userId));
    res.json({ ...(await loadUserSubscription(db, user.id)), currency: await premiumCurrency(db), methods: PAYMENT_METHODS, maxDays: MAX_EXTEND_DAYS });
  });

  router.post('/:userId/extend', async (req: Request, res) => {
    const admin = currentAdmin(req);
    const body = extendBody.parse(req.body);
    const user = await loadUser(db, String(req.params.userId));
    if (user.status === 'deleted') throw conflict('This account has been deleted.', 'user_deleted');

    const currency = await premiumCurrency(db);
    if (body.payment && body.payment.currency !== currency) {
      throw new ApiError(400, 'wrong_currency', `Record the payment in ${currency}, the Premium plan’s currency.`);
    }
    if (body.payment) {
      // Received today or earlier (a day of slack for time zones), and not years ago.
      const paid = Date.parse(body.payment.paidOn);
      if (paid > Date.now() + 86_400_000) throw new ApiError(400, 'invalid_date', 'The payment date can’t be in the future.');
      if (paid < Date.now() - 2 * 366 * 86_400_000) throw new ApiError(400, 'invalid_date', 'The payment date is more than two years ago.');
    }

    const result = await db
      .transaction(async (tx) => {
        return applyExtension(tx, req, admin, user, body);
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) {
          throw conflict('A payment with this method and transaction reference is already recorded.', 'duplicate_payment');
        }
        throw error;
      });

    res.json({ ...(await loadUserSubscription(db, user.id)), result: result.action });
  });

  router.post('/:userId/cancel', async (req: Request, res) => {
    const admin = currentAdmin(req);
    const { reason } = cancelBody.parse(req.body);
    const user = await loadUser(db, String(req.params.userId));
    await db.transaction(async (tx) => {
      const current = (await tx.query<SubRow>(`${SUB_SELECT} WHERE s.user_id = $1 FOR UPDATE`, [user.id])).rows[0];
      if (!current || current.effective_status !== 'active') throw conflict('This user has no running Premium subscription.', 'not_active');
      await cancelSubscription(tx, req, admin, user, current.current_period_end, reason);
    });
    res.json(await loadUserSubscription(db, user.id));
  });

  return router;
}

/** Ends Premium now. Used by "cancel" and when an account is deleted. */
export async function cancelSubscription(
  tx: Queryable,
  req: Request,
  admin: { id: string; email: string },
  user: { id: string; email: string },
  endBefore: unknown,
  reason: string,
) {
  await tx.query(
    `UPDATE subscriptions SET status = 'cancelled', cancelled_at = now(), current_period_end = LEAST(current_period_end, now()), updated_at = now() WHERE user_id = $1`,
    [user.id],
  );
  await tx.query(
    `INSERT INTO subscription_history (user_id, action, period_end_before, period_end_after, note, admin_id, admin_email)
     VALUES ($1, 'cancelled', $2, now(), $3, $4, $5)`,
    [user.id, endBefore, reason, admin.id, admin.email],
  );
  await recordAudit(tx, req, {
    admin,
    action: 'subscription.cancel',
    target: { type: 'user', id: user.id, label: user.email },
    result: 'success',
    details: { endedEarly: true },
  });
}

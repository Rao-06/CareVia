import { Router, type Request } from 'express';
import { z } from 'zod';

import type { Db } from '../db.js';
import { iso } from '../db.js';
import { conflict, notFound } from '../http/errors.js';
import { isoDate, uuidParam } from '../http/schemas.js';
import { recordAudit } from './audit.js';
import { currentAdmin, requireRole } from './session.js';
import { dateOnly, PAYMENT_METHODS, PAYMENT_SELECT, paymentSelect, toPayment, type PaymentRow } from './subscriptions-routes.js';

/**
 * Verified payments (Modules 9–10).
 *
 *   GET  /admin/payments           list: date range, search, method, status
 *   POST /admin/payments/:id/void  super administrators only, with a reason
 *
 * Payments are recorded from the subscriptions screens (extend with
 * payment). They are never edited or deleted: a mistake is voided, which
 * keeps the record and takes it out of revenue. Voiding doesn't change the
 * subscription; cancel it separately if the days shouldn't stand.
 */

const SORTS = { paidOn: 'p.paid_on', amount: 'p.amount_minor', recordedAt: 'p.verified_at' } as const;

const listQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    search: z.string().trim().max(120).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    status: z.enum(['verified', 'voided']).optional(),
    userId: uuidParam.optional(),
    sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS]).default('paidOn'),
    dir: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((n) => [10, 20, 50, 100].includes(n), 'Page size must be 10, 20, 50 or 100')
      .default(20),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'The start date must be on or before the end date', path: ['from'] });

const voidBody = z.object({ reason: z.string().trim().min(5).max(300) });

const likePattern = (text: string) => `%${text.replace(/[\%_]/g, (c) => `\${c}`)}%`;

export function adminPaymentsRoutes(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query);
    const params: unknown[] = [];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where: string[] = [];
    if (q.from) where.push(`p.paid_on >= ${add(q.from)}::date`);
    if (q.to) where.push(`p.paid_on <= ${add(q.to)}::date`);
    if (q.method) where.push(`p.method = ${add(q.method)}`);
    if (q.status) where.push(`p.status = ${add(q.status)}`);
    if (q.userId) where.push(`p.user_id = ${add(q.userId)}`);
    if (q.search) {
      const s = add(likePattern(q.search));
      where.push(`(u.full_name ILIKE ${s} ESCAPE '\' OR u.email ILIKE ${s} ESCAPE '\' OR p.reference ILIKE ${s} ESCAPE '\')`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countParams = [...params];
    const limit = add(q.pageSize);
    const offset = add((q.page - 1) * q.pageSize);

    const [rows, total] = await Promise.all([
      db.query<PaymentRow & { full_name: string; email: string; account_status: string }>(
        `${paymentSelect({ columns: 'u.full_name, u.email, u.status AS account_status', joins: 'JOIN users u ON u.id = p.user_id' })}
          ${whereSql}
          ORDER BY ${SORTS[q.sort]} ${q.dir === 'asc' ? 'ASC' : 'DESC'}, p.verified_at DESC
          LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM subscription_payments p JOIN users u ON u.id = p.user_id ${whereSql}`,
        countParams,
      ),
    ]);

    res.json({
      items: rows.rows.map((r) => ({ ...toPayment(r), user: { id: r.user_id, fullName: r.full_name, email: r.email, status: r.account_status } })),
      total: total.rows[0]!.n,
      page: q.page,
      pageSize: q.pageSize,
    });
  });

  router.post('/:id/void', requireRole('super_admin'), async (req: Request, res) => {
    const admin = currentAdmin(req);
    const { reason } = voidBody.parse(req.body);
    const id = uuidParam.safeParse(req.params.id);
    if (!id.success) throw notFound('This payment could not be found.');

    const updated = await db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string; status: string; user_id: string; amount_minor: string; currency: string; paid_on: unknown; email: string }>(
        `SELECT p.id, p.status, p.user_id, p.amount_minor, p.currency, p.paid_on, u.email
           FROM subscription_payments p JOIN users u ON u.id = p.user_id WHERE p.id = $1 FOR UPDATE OF p`,
        [id.data],
      );
      const payment = rows[0];
      if (!payment) throw notFound('This payment could not be found.');
      if (payment.status === 'voided') throw conflict('This payment is already voided.', 'already_voided');
      await tx.query(
        `UPDATE subscription_payments
            SET status = 'voided', voided_at = now(), voided_by_admin_id = $2, voided_by_email = $3, void_reason = $4
          WHERE id = $1`,
        [payment.id, admin.id, admin.email, reason],
      );
      await recordAudit(tx, req, {
        admin,
        action: 'payment.void',
        target: { type: 'user', id: payment.user_id, label: payment.email },
        result: 'success',
        details: { paymentId: payment.id, amountMinor: Number(payment.amount_minor), currency: payment.currency, paidOn: dateOnly(payment.paid_on) },
      });
      return payment.id;
    });

    const { rows } = await db.query<PaymentRow>(`${PAYMENT_SELECT} WHERE p.id = $1`, [updated]);
    res.json({ ...toPayment(rows[0]!), voidedAt: iso(rows[0]!.voided_at) });
  });

  return router;
}

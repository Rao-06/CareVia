import { Router, type Request } from 'express';
import { z } from 'zod';

import type { Db } from '../db.js';
import { brandedEmail, sendInBackground, type Mailer } from '../email.js';
import { iso, isoOrNull } from '../db.js';
import { paymentRequestsNotSetUp, type PaymentRequestRow } from '../domain/payments.js';
import { ApiError, conflict, notFound } from '../http/errors.js';
import { isoDate, uuidParam } from '../http/schemas.js';
import { isUniqueViolation } from '../routes/auth.js';
import type { Uploads } from '../uploads.js';
import { recordAudit } from './audit.js';
import { currentAdmin } from './session.js';
import { MAX_EXTEND_DAYS, applyExtension, loadUserSubscription, premiumCurrency } from './subscriptions-routes.js';

/**
 * Payment requests sent from the app (transaction ID + receipt screenshot).
 *
 *   GET  /admin/payment-requests?status=pending|approved|rejected|all
 *   GET  /admin/payment-requests/:id/screenshot
 *   POST /admin/payment-requests/:id/approve   { days, amountMinor, paidOn, note? }  records a verified payment and adds Premium days
 *   POST /admin/payment-requests/:id/reject    { reason }                            the patient sees the reason in the app
 *
 * The screenshot is a payment receipt, not a medical record. Approving runs
 * exactly the same code as "Extend" on the Subscriptions page.
 */

type Row = PaymentRequestRow & {
  full_name: string;
  email: string;
  user_status: string;
  offer_code: string;
  offer_name: string | null;
  offer_price_minor: string | number | null;
  offer_currency: string | null;
  offer_period_months: number | null;
};

const toAdminRequest = (r: Row) => ({
  id: r.id,
  user: { id: r.user_id, fullName: r.full_name, email: r.email, status: r.user_status },
  method: r.method,
  transactionId: r.transaction_id,
  status: r.status,
  submittedAt: iso(r.submitted_at),
  reviewedAt: isoOrNull(r.reviewed_at),
  reviewedBy: r.reviewed_by_email,
  note: r.review_note,
  paymentId: r.payment_id,
  /** The Premium offer the patient paid for (older requests: the main Premium plan). */
  plan: {
    code: r.offer_code,
    name: r.offer_name ?? 'Premium',
    priceMinor: r.offer_price_minor === null ? null : Number(r.offer_price_minor),
    currency: r.offer_currency,
    periodDays: r.offer_period_months ? Number(r.offer_period_months) * 30 : null,
  },
});

// to_jsonb(r) ->> 'plan_code': NULL (not an error) before db/13 adds the column.
const SELECT = `SELECT r.*, u.full_name, u.email, u.status AS user_status,
                       COALESCE(to_jsonb(r) ->> 'plan_code', 'premium') AS offer_code, p.name AS offer_name,
                       p.price_minor AS offer_price_minor, p.currency AS offer_currency, p.period_months AS offer_period_months
                  FROM payment_requests r JOIN users u ON u.id = r.user_id
                  LEFT JOIN plans p ON p.code = COALESCE(to_jsonb(r) ->> 'plan_code', 'premium')`;

const listQuery = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending') });
const approveBody = z.object({
  days: z.number().int().min(1).max(MAX_EXTEND_DAYS),
  amountMinor: z.number().int().min(1).max(100_000_000_00),
  paidOn: isoDate,
  note: z.string().trim().max(300).optional().transform((v) => v || null),
});
const rejectBody = z.object({ reason: z.string().trim().min(5, 'Please give the patient a short reason (at least 5 characters).').max(300) });

export function adminPaymentRequestsRoutes(db: Db, uploads: Uploads, mailer: Mailer): Router {
  const router = Router();

  const load = async (rawId: string, lock = false, q: Pick<Db, 'query'> = db): Promise<Row> => {
    const id = uuidParam.safeParse(rawId);
    if (!id.success) throw notFound('This payment request could not be found.');
    const { rows } = await q.query<Row>(`${SELECT} WHERE r.id = $1${lock ? ' FOR UPDATE OF r' : ''}`, [id.data]).catch(paymentRequestsNotSetUp);
    if (!rows[0]) throw notFound('This payment request could not be found.');
    return rows[0];
  };

  router.get('/', async (req, res) => {
    const { status } = listQuery.parse(req.query);
    const { rows } = await db
      .query<Row>(
        `${SELECT} ${status === 'all' ? '' : 'WHERE r.status = $1'} ORDER BY ${status === 'pending' ? 'r.submitted_at ASC' : 'r.submitted_at DESC'} LIMIT 200`,
        status === 'all' ? [] : [status],
      )
      .catch(paymentRequestsNotSetUp);
    const { rows: counts } = await db.query<{ pending: string }>(`SELECT count(*) AS pending FROM payment_requests WHERE status = 'pending'`);
    const { rows: plan } = await db.query<{ price_minor: string | null; period_months: number | null }>(
      `SELECT price_minor, period_months FROM plans WHERE code = 'premium'`,
    );
    res.json({
      requests: rows.map(toAdminRequest),
      pendingCount: Number(counts[0]?.pending ?? 0),
      // To fill in the approve form: the Premium price and how many days it buys.
      premium: {
        currency: await premiumCurrency(db),
        priceMinor: plan[0]?.price_minor === null || plan[0]?.price_minor === undefined ? null : Number(plan[0].price_minor),
        periodDays: plan[0]?.period_months ? Number(plan[0].period_months) * 30 : 30,
      },
      maxDays: MAX_EXTEND_DAYS,
    });
  });

  router.get('/:id/screenshot', async (req, res) => {
    const row = await load(String(req.params.id));
    uploads.send(res, row.screenshot_path, row.screenshot_type);
  });

  router.post('/:id/approve', async (req: Request, res) => {
    const admin = currentAdmin(req);
    const body = approveBody.parse(req.body);
    const paid = Date.parse(body.paidOn);
    if (paid > Date.now() + 86_400_000) throw new ApiError(400, 'invalid_date', 'The payment date can’t be in the future.');
    if (paid < Date.now() - 2 * 366 * 86_400_000) throw new ApiError(400, 'invalid_date', 'The payment date is more than two years ago.');

    const result = await db
      .transaction(async (tx) => {
        const request = await load(String(req.params.id), true, tx);
        if (request.status !== 'pending') throw conflict('This request has already been reviewed.', 'already_reviewed');
        if (request.user_status === 'deleted') throw conflict('This account has been deleted.', 'user_deleted');
        // The currency of the offer that was paid for.
        const currency = request.offer_currency ?? (await premiumCurrency(tx));
        const extension = await applyExtension(tx, req, admin, { id: request.user_id, email: request.email }, {
          days: body.days,
          payment: { amountMinor: body.amountMinor, currency, method: request.method, reference: request.transaction_id, paidOn: body.paidOn },
          note: body.note ?? 'Payment request from the app',
        });
        await tx.query(
          `UPDATE payment_requests SET status = 'approved', reviewed_at = now(), reviewed_by_admin_id = $2, reviewed_by_email = $3, review_note = $4, payment_id = $5 WHERE id = $1`,
          [request.id, admin.id, admin.email, body.note, extension.paymentId],
        );
        await recordAudit(tx, req, {
          admin,
          action: 'payment_request.approve',
          target: { type: 'user', id: request.user_id, label: request.email },
          result: 'success',
          details: { requestId: request.id, plan: request.offer_code, days: body.days, amountMinor: body.amountMinor, currency, paymentId: extension.paymentId },
        });
        return { userId: request.user_id, email: request.email, name: request.full_name };
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) {
          throw conflict('A payment with this transaction ID is already recorded. Check the Payments page before approving.', 'duplicate_payment');
        }
        throw error;
      });
    const subscription = await loadUserSubscription(db, result.userId);
    const approved = brandedEmail({
      heading: 'Your Premium payment was approved',
      paragraphs: [
        `Hello ${result.name},`,
        `Thank you. We checked your payment and added ${body.days} days of Carevia Premium to your account. Open the app to use every Premium feature.`,
      ],
    });
    sendInBackground(mailer, { to: result.email, subject: 'Carevia Premium is active', ...approved }, 'Payment approved');
    res.json({ request: toAdminRequest(await load(String(req.params.id))), subscription });
  });

  router.post('/:id/reject', async (req: Request, res) => {
    const admin = currentAdmin(req);
    const { reason } = rejectBody.parse(req.body);
    const rejected = await db.transaction(async (tx) => {
      const request = await load(String(req.params.id), true, tx);
      if (request.status !== 'pending') throw conflict('This request has already been reviewed.', 'already_reviewed');
      await tx.query(
        `UPDATE payment_requests SET status = 'rejected', reviewed_at = now(), reviewed_by_admin_id = $2, reviewed_by_email = $3, review_note = $4 WHERE id = $1`,
        [request.id, admin.id, admin.email, reason],
      );
      await recordAudit(tx, req, {
        admin,
        action: 'payment_request.reject',
        target: { type: 'user', id: request.user_id, label: request.email },
        result: 'success',
        details: { requestId: request.id, reason },
      });
      return request;
    });
    const content = brandedEmail({
      heading: 'We couldn’t confirm your payment',
      paragraphs: [
        `Hello ${rejected.full_name},`,
        `We checked your Premium payment request (transaction ID ${rejected.transaction_id}) but couldn’t confirm it. The reason is below.`,
        'If you think this is a mistake, you can send a new request from the Plans screen in the app.',
      ],
      highlight: { label: 'Reason', value: reason },
    });
    sendInBackground(mailer, { to: rejected.email, subject: 'About your Carevia payment request', ...content }, 'Payment rejected');
    res.json({ request: toAdminRequest(await load(String(req.params.id))) });
  });

  return router;
}

import { randomUUID } from 'node:crypto';

import { Router } from 'express';
import { z } from 'zod';

import type { Db } from '../db.js';
import { PAYMENT_ACCOUNTS, PAYMENT_REQUEST_METHODS, latestPaymentRequest, paymentRequestsNotSetUp, toOwnPaymentRequest, type PaymentRequestRow } from '../domain/payments.js';
import { planSummaries, userPlan } from '../domain/plan.js';
import { currentUser } from '../http/auth.js';
import { ApiError } from '../http/errors.js';
import { conflict } from '../http/errors.js';
import { createLimiter } from '../http/rate-limit.js';
import { isUniqueViolation } from './auth.js';
import type { Uploads } from '../uploads.js';

/** Requests a patient can send in a day (a typo can be corrected, but the screen can't be spammed). */
export const PAYMENT_REQUESTS_PER_DAY = 10;

const paymentRequestFields = z.object({
  method: z.enum(PAYMENT_REQUEST_METHODS),
  transactionId: z
    .string()
    .trim()
    .min(4, 'Please enter the transaction ID from your receipt.')
    .max(80)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/, 'The transaction ID can contain letters, numbers, spaces and . _ / -'),
});

/**
 * GET  /plan                    the account's plan and both plans' details (read-only)
 * GET  /plan/payment            where to pay for Premium, and the latest request's status
 * POST /plan/payment-requests   send a transaction ID and receipt screenshot (multipart: photo, method, transactionId)
 *
 * Sending a request never changes the plan: an administrator checks the
 * payment and approves it in the admin dashboard, which then adds Premium days.
 */
export function planRoutes(db: Db, uploads: Uploads): Router {
  const router = Router();
  const requestLimiter = createLimiter({
    windowMs: 24 * 60 * 60_000,
    max: PAYMENT_REQUESTS_PER_DAY,
    message: 'You have sent several payment details today. Please wait for Carevia to check them, or try again tomorrow.',
  });

  router.get('/', async (req, res) => {
    const [plan, plans] = await Promise.all([userPlan(db, currentUser(req).id), planSummaries(db)]);
    res.json({ plan, plans });
  });

  router.get('/payment', async (req, res) => {
    res.json({ accounts: PAYMENT_ACCOUNTS, latestRequest: await latestPaymentRequest(db, currentUser(req).id) });
  });

  router.post('/payment-requests', uploads.single, async (req, res) => {
    const user = currentUser(req);
    if (user.accountType === 'caregiver') {
      throw new ApiError(403, 'caregiver_account', 'Plans are for people who take medicines. Caregiver accounts are free.');
    }
    const fields = paymentRequestFields.parse(req.body ?? {});
    const latest = await latestPaymentRequest(db, user.id);
    if (latest?.status === 'pending') {
      throw conflict('Your earlier payment is still being checked. Carevia will update your plan soon.', 'request_pending');
    }
    requestLimiter.hit(user.id);
    const saved = await uploads.save(req.file);
    try {
      const { rows } = await db
        .query<PaymentRequestRow>(
          `INSERT INTO payment_requests (id, user_id, method, transaction_id, screenshot_path, screenshot_type)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [randomUUID(), user.id, fields.method, fields.transactionId, saved.fileName, saved.type],
        )
        .catch(paymentRequestsNotSetUp);
      res.status(201).json(toOwnPaymentRequest(rows[0]!));
    } catch (error) {
      await uploads.remove(saved.fileName);
      if (isUniqueViolation(error)) {
        const constraint = (error as { constraint?: string }).constraint ?? '';
        if (constraint.includes('one_pending')) {
          throw conflict('Your earlier payment is still being checked. Carevia will update your plan soon.', 'request_pending');
        }
        throw conflict('This transaction ID has already been sent. Please check it, or contact Carevia.', 'duplicate_transaction');
      }
      throw error;
    }
  });

  return router;
}

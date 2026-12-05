import type { Queryable } from '../db.js';
import { iso, isoOrNull } from '../db.js';
import { ApiError } from '../http/errors.js';

/**
 * Where patients send money for Premium. Shown in the app exactly as written
 * here, so changing an account only needs a change in this file (no new app
 * build). Carevia never takes payments itself: the patient pays from their
 * own bank or Easypaisa app, then sends the transaction ID and a screenshot,
 * and an administrator checks it before Premium is switched on.
 */
export const PAYMENT_ACCOUNTS = [
  {
    method: 'bank_transfer',
    provider: 'Meezan Bank',
    accountTitle: 'Muhammad Ihtisham Sajjad',
    accountNumber: '98110107090428',
  },
  {
    method: 'easypaisa',
    provider: 'Easypaisa',
    accountTitle: 'Muhammad Ihtisham Sajjad',
    accountNumber: '+923177953504',
  },
] as const;

export type PaymentRequestMethod = (typeof PAYMENT_ACCOUNTS)[number]['method'];
export const PAYMENT_REQUEST_METHODS = PAYMENT_ACCOUNTS.map((a) => a.method) as [PaymentRequestMethod, ...PaymentRequestMethod[]];

export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentRequestRow {
  id: string;
  user_id: string;
  method: PaymentRequestMethod;
  transaction_id: string;
  screenshot_path: string;
  screenshot_type: string;
  status: PaymentRequestStatus;
  submitted_at: unknown;
  reviewed_at: unknown;
  reviewed_by_email: string | null;
  review_note: string | null;
  payment_id: string | null;
}

/** What the patient sees about their own request (never who reviewed it, or the file path). */
export const toOwnPaymentRequest = (r: PaymentRequestRow) => ({
  id: r.id,
  method: r.method,
  transactionId: r.transaction_id,
  status: r.status,
  submittedAt: iso(r.submitted_at),
  reviewedAt: isoOrNull(r.reviewed_at),
  /** Shown only when a request was rejected, so the patient knows what to fix. */
  reason: r.status === 'rejected' ? r.review_note : null,
});

/** A missing table is a setup step, not a crash. */
export function paymentRequestsNotSetUp(error: unknown): never {
  if ((error as { code?: string })?.code === '42P01') {
    throw new ApiError(503, 'database_update_needed', 'Payment requests need a database update: run db/07-payment-requests.sql (see backend/README.md).');
  }
  throw error;
}

/** The patient's most recent request, or null. */
export async function latestPaymentRequest(db: Queryable, userId: string) {
  const { rows } = await db
    .query<PaymentRequestRow>(`SELECT * FROM payment_requests WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT 1`, [userId])
    .catch(paymentRequestsNotSetUp);
  return rows[0] ? toOwnPaymentRequest(rows[0]) : null;
}

import { apiRequest, apiUrl } from '@/services/api';

import type { UserSubscription } from '@/features/subscriptions/api';

/**
 * Payment requests sent from the app (backend: admin/payment-requests-routes.ts).
 * The patient pays Carevia outside the app and sends the transaction ID and a
 * receipt screenshot; an administrator checks it and approves or rejects it.
 */

export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';
export type PaymentRequestMethod = 'bank_transfer' | 'easypaisa';

export const REQUEST_METHOD_LABELS: Record<PaymentRequestMethod, string> = {
  bank_transfer: 'Meezan Bank transfer',
  easypaisa: 'Easypaisa',
};

export interface PaymentRequest {
  id: string;
  user: { id: string; fullName: string; email: string; status: string };
  method: PaymentRequestMethod;
  transactionId: string;
  status: PaymentRequestStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  note: string | null;
  paymentId: string | null;
  /** The Premium offer the patient paid for (older servers don't send it). */
  plan?: { code: string; name: string; priceMinor: number | null; currency: string | null; periodDays: number | null };
}

export interface PaymentRequestList {
  requests: PaymentRequest[];
  pendingCount: number;
  premium: { currency: string; priceMinor: number | null; periodDays: number };
  maxDays: number;
}

export const listPaymentRequests = (status: PaymentRequestStatus | 'all', signal?: AbortSignal) =>
  apiRequest<PaymentRequestList>('GET', '/admin/payment-requests', { query: { status }, signal });

/** The receipt screenshot (same-origin, sent with the admin session cookie). */
export const screenshotUrl = (id: string) => apiUrl(`/admin/payment-requests/${encodeURIComponent(id)}/screenshot`);

export const approvePaymentRequest = (id: string, body: { days: number; amountMinor: number; paidOn: string; note?: string }) =>
  apiRequest<{ request: PaymentRequest; subscription: UserSubscription }>('POST', `/admin/payment-requests/${encodeURIComponent(id)}/approve`, {
    json: body,
  });

export const rejectPaymentRequest = (id: string, reason: string) =>
  apiRequest<{ request: PaymentRequest }>('POST', `/admin/payment-requests/${encodeURIComponent(id)}/reject`, { json: { reason } });

import type { AccountStatus } from '@/components/ui';
import { apiRequest } from '@/services/api';
import type { DateRange, Granularity } from '@/utils/date-range';

/**
 * Subscriptions, verified payments and sales (backend:
 * subscriptions-routes.ts, payments-routes.ts, sales-routes.ts).
 * Amounts are in minor units (paisa, cents).
 */

export type PaymentMethod = 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'card' | 'cash' | 'other';
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'Bank transfer',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  card: 'Card',
  cash: 'Cash',
  other: 'Other',
};

export type EffectiveSubscriptionStatus = 'active' | 'expired' | 'cancelled';

export interface Subscription {
  status: EffectiveSubscriptionStatus;
  startedAt: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelledAt: string | null;
  daysLeft: number;
}

export interface Payment {
  id: string;
  amountMinor: number;
  currency: string;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  note: string | null;
  status: 'verified' | 'voided';
  verifiedBy: string;
  verifiedAt: string;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  days: number | null;
  kind: 'new' | 'renewal' | null;
}

export interface HistoryEntry {
  id: string;
  action: 'activated' | 'extended' | 'cancelled';
  days: number | null;
  periodEndBefore: string | null;
  periodEndAfter: string | null;
  paymentId: string | null;
  complimentary: boolean;
  note: string | null;
  admin: string;
  at: string;
}

export interface UserSubscription {
  subscription: Subscription | null;
  history: HistoryEntry[];
  payments: Payment[];
  currency: string;
  methods: PaymentMethod[];
  maxDays: number;
}

export interface ExtendRequest {
  days: number;
  payment: { amountMinor: number; currency: string; method: PaymentMethod; reference?: string; paidOn: string } | null;
  note?: string;
}

export const getUserSubscription = (userId: string, signal?: AbortSignal) =>
  apiRequest<UserSubscription>('GET', `/admin/subscriptions/${encodeURIComponent(userId)}`, { signal });

export const extendSubscription = (userId: string, body: ExtendRequest) =>
  apiRequest<Omit<UserSubscription, 'currency' | 'methods' | 'maxDays'> & { result: 'activated' | 'extended' }>(
    'POST',
    `/admin/subscriptions/${encodeURIComponent(userId)}/extend`,
    { json: body },
  );

export const cancelSubscription = (userId: string, reason: string) =>
  apiRequest<UserSubscription>('POST', `/admin/subscriptions/${encodeURIComponent(userId)}/cancel`, { json: { reason } });

/* ---------- Lists ---------- */

export interface SubscriptionListItem extends Subscription {
  user: { id: string; fullName: string; email: string; status: AccountStatus };
  lastPaidOn: string | null;
  payments: number;
  paidTotalMinor: number;
}

export type SubscriptionSortKey = 'endsAt' | 'startedAt' | 'name' | 'lastPayment';

export interface SubscriptionListQuery {
  status?: EffectiveSubscriptionStatus;
  search?: string;
  sort: SubscriptionSortKey;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface SubscriptionListPage {
  items: SubscriptionListItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<EffectiveSubscriptionStatus, number>;
  currency: string;
}

export const listSubscriptions = (query: SubscriptionListQuery, signal?: AbortSignal) =>
  apiRequest<SubscriptionListPage>('GET', '/admin/subscriptions', { query: { ...query }, signal });

export interface PaymentListItem extends Payment {
  user: { id: string; fullName: string; email: string; status: AccountStatus };
}

export type PaymentSortKey = 'paidOn' | 'amount' | 'recordedAt';

export interface PaymentListQuery {
  from?: string;
  to?: string;
  search?: string;
  method?: PaymentMethod;
  status?: 'verified' | 'voided';
  sort: PaymentSortKey;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export const listPayments = (query: PaymentListQuery, signal?: AbortSignal) =>
  apiRequest<{ items: PaymentListItem[]; total: number; page: number; pageSize: number }>('GET', '/admin/payments', { query: { ...query }, signal });

export const voidPayment = (id: string, reason: string) => apiRequest<Payment>('POST', `/admin/payments/${encodeURIComponent(id)}/void`, { json: { reason } });

/* ---------- Sales (Module 10) ---------- */

export interface BucketCount {
  bucket: string;
  count: number;
}

export interface SalesData {
  range: DateRange & { tz: string; granularity: Granularity };
  currency: string;
  revenueMinor: number;
  previousRevenueMinor: number;
  payments: number;
  previousPayments: number;
  averageMinor: number | null;
  otherCurrencies: { currency: string; amountMinor: number; payments: number }[];
  newSubscriptions: number;
  previousNewSubscriptions: number;
  renewals: number;
  previousRenewals: number;
  complimentary: number;
  cancellations: number;
  voided: { payments: number; amountMinor: number };
  byMethod: { method: PaymentMethod; payments: number; amountMinor: number }[];
  series: {
    revenue: { bucket: string; amountMinor: number; payments: number }[];
    newSubscriptions: BucketCount[];
    renewals: BucketCount[];
  };
}

export const getSales = (range: DateRange, tz: string, granularity: Granularity, signal?: AbortSignal) =>
  apiRequest<SalesData>('GET', '/admin/sales', { query: { ...range, tz, granularity }, signal });

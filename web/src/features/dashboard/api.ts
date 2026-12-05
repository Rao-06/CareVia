import { apiRequest } from '@/services/api';
import type { DateRange, Granularity } from '@/utils/date-range';

/** Response of GET /admin/dashboard (backend/src/admin/dashboard-routes.ts). Counts only, no medical data. */
export interface BucketPoint {
  bucket: string;
  count: number;
}

export interface DashboardData {
  range: DateRange & { tz: string; granularity: Granularity };
  accounts: {
    total: number;
    active: number;
    deactivated: number;
    newInRange: number;
    newInPreviousRange: number;
  };
  plans: { basic: number; premium: number; subscriptionsAvailable: boolean; note: string | null };
  subscriptions: { activePremium: number; expiredPremium: number; cancelledPremium: number; unavailableReason: string | null };
  /** Verified payments only. Amounts in minor units of `currency`. */
  sales: {
    currency: string;
    subscriptionSales: number;
    previousSubscriptionSales: number;
    verifiedRevenue: number;
    previousVerifiedRevenue: number;
    unavailableReason: string | null;
  };
  caregivers: {
    accounts: number;
    activeConnections: number;
    pendingInvites: number;
    endedConnections: number;
    newConnectionsInRange: number;
    newConnectionsInPreviousRange: number;
  };
  series: {
    registrations: BucketPoint[];
    caregiverAccounts: BucketPoint[];
    connections: BucketPoint[];
    /** Premium started (first time or again), per bucket. */
    premiumStarts: BucketPoint[];
    revenue: { bucket: string; amountMinor: number; payments: number }[];
  };
}

export function getDashboard(range: DateRange, tz: string, granularity: Granularity, signal?: AbortSignal): Promise<DashboardData> {
  return apiRequest<DashboardData>('GET', '/admin/dashboard', { query: { ...range, tz, granularity }, signal });
}

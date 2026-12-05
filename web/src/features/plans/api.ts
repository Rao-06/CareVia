import type { PlanName } from '@/components/ui';
import { apiRequest } from '@/services/api';

/**
 * Plans (backend: src/admin/plans-routes.ts). A plan's price is what new
 * subscriptions will cost; it is never used as a revenue figure.
 */

export type FeatureAvailability = 'in_app' | 'not_built' | 'not_defined';

export interface PlanFeature {
  key: string;
  label: string;
  description: string;
  availability: FeatureAvailability;
}

export interface Plan {
  code: PlanName;
  name: string;
  description: string;
  free: boolean;
  /** Minor units (paisa, cents); null until a super administrator sets it. */
  priceMinor: number | null;
  currency: string;
  periodMonths: number | null;
  /** What the app does on this plan: from the backend code, not editable. */
  features: PlanFeature[];
  /** Short selling points written by an administrator; null until db/06-plan-benefits.sql has run. */
  benefits: string[] | null;
  /** Accounts on this plan; null when it can't be known yet. */
  accounts: number | null;
  accountsUnavailableReason: string | null;
  updatedAt: string;
  updatedBy: { name: string; email: string } | null;
}

export interface PlansResponse {
  plans: Plan[];
  limitsEnforced: boolean;
  limitsNote: string | null;
  currencies: string[];
  periods: number[];
  maxBenefits: number;
}

export interface PlanUpdate {
  name?: string;
  description?: string;
  benefits?: string[];
  priceMinor?: number;
  currency?: string;
  periodMonths?: number;
}

export const getPlans = (signal?: AbortSignal) => apiRequest<PlansResponse>('GET', '/admin/plans', { signal });

export const updatePlan = (code: PlanName, update: PlanUpdate) => apiRequest<Plan>('PATCH', `/admin/plans/${code}`, { json: update });

/** "per month", "every 3 months", "per year". */
export function periodLabel(months: number | null): string {
  if (months === null) return '';
  if (months === 1) return 'per month';
  if (months === 12) return 'per year';
  return `every ${months} months`;
}

/** "1 month", "3 months", "1 year". */
export function periodName(months: number): string {
  return months === 1 ? '1 month' : months === 12 ? '1 year' : `${months} months`;
}

export type PlanStatus = 'free' | 'on_sale' | 'price_not_set';

/** Where a plan stands, from its real values: Basic is always free; Premium can be sold once it has a price and period. */
export function planStatus(plan: Plan): PlanStatus {
  if (plan.free) return 'free';
  return plan.priceMinor !== null && plan.periodMonths !== null ? 'on_sale' : 'price_not_set';
}

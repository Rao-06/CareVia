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
  /** "basic", "premium", or another Premium offer such as "premium-yearly". */
  code: string;
  /** Basic is free; every other plan is a Premium offer with the same Premium features. */
  tier: PlanName;
  /** Basic and the main Premium plan: always exist (Premium can be hidden, not deleted). */
  main: boolean;
  name: string;
  description: string;
  free: boolean;
  /** Shown in the app. Hidden offers can't be bought; people already on them keep Premium. */
  active: boolean;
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
  /** Payment requests that name this offer. */
  paymentRequests: number;
  /** Only an extra offer nobody has asked to pay for can be deleted. */
  deletable: boolean;
  updatedAt: string;
  updatedBy: { name: string; email: string } | null;
}

export interface PlansResponse {
  plans: Plan[];
  /** False: plans are turned off and every feature is free for everyone. */
  plansEnabled: boolean;
  /** False until db/13-plan-offers-and-free-mode.sql has run. */
  offersAvailable: boolean;
  maxOffers: number;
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
  active?: boolean;
}

export interface NewPlan {
  name: string;
  description: string;
  benefits: string[];
  priceMinor: number;
  currency: string;
  periodMonths: number;
}

export const getPlans = (signal?: AbortSignal) => apiRequest<PlansResponse>('GET', '/admin/plans', { signal });

export const updatePlan = (code: string, update: PlanUpdate) =>
  apiRequest<Plan>('PATCH', `/admin/plans/${encodeURIComponent(code)}`, { json: update });

/** Adds a Premium offer (super administrators only). */
export const createPlan = (plan: NewPlan) => apiRequest<Plan>('POST', '/admin/plans', { json: plan });

/** Deletes an offer nobody has asked to pay for (super administrators only). */
export const deletePlan = (code: string) => apiRequest<void>('DELETE', `/admin/plans/${encodeURIComponent(code)}`);

/** Plans on or off. Off: every feature is free for everyone and the app hides plans. */
export const setPlansEnabled = (plansEnabled: boolean) =>
  apiRequest<{ plansEnabled: boolean }>('PUT', '/admin/plans/settings', { json: { plansEnabled } });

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

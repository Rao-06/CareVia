import { formatLongDate, toIsoDate } from '@/utils/date';

import type { PlanSummary, UserPlan } from '../types';

const day = (isoTime: string) => formatLongDate(toIsoDate(new Date(isoTime)));

/**
 * One line about the account's plan, e.g. "Premium · until 3 January 2027",
 * "Basic · Premium ended 2 December 2026" or "Basic".
 */
export function describePlan(plan: UserPlan): string {
  const { status, periodEnd } = plan.subscription;
  if (plan.code === 'premium') return periodEnd ? `${plan.name} · until ${day(periodEnd)}` : plan.name;
  if (status === 'expired' && periodEnd) return `${plan.name} · Premium ended ${day(periodEnd)}`;
  if (status === 'cancelled') return `${plan.name} · Premium was cancelled`;
  return plan.name;
}

/**
 * A plan's price, e.g. "PKR 499 per month" or "USD 4.50 every 3 months".
 * Every currency Carevia prices in has two decimal places.
 */
export function formatPlanPrice(price: NonNullable<PlanSummary['price']>): string {
  const major = price.amountMinor / 100;
  const amount = Number.isInteger(major) ? String(major) : major.toFixed(2);
  const period =
    price.periodMonths === 1 ? 'per month' : price.periodMonths === 12 ? 'per year' : `every ${price.periodMonths} months`;
  return `${price.currency} ${amount} ${period}`;
}

/**
 * Plans and subscriptions, as the admin queries see them. THE ONE PLACE that
 * decides who is Premium.
 *
 * A user is Premium while their subscription (db/05-subscriptions.sql) is
 * active and its end date is in the future. Everyone else is on the free
 * Basic plan. Premium is given only by an administrator who has checked a
 * payment, or given complimentary days with a reason.
 */

export type PlanName = 'basic' | 'premium';
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'none';

/** Subscriptions are recorded (Module 9). Kept so the API shape stays the same. */
export const SUBSCRIPTIONS_AVAILABLE = true;
export const SUBSCRIPTIONS_UNAVAILABLE_REASON = 'Subscriptions are not recorded yet.';

/** Effective status of a subscriptions row aliased `s`. */
export const subscriptionStatusSql = (s = 's') =>
  `CASE WHEN ${s}.status = 'cancelled' THEN 'cancelled' WHEN ${s}.current_period_end > now() THEN 'active' ELSE 'expired' END`;

/** SQL: a subscriptions row aliased `s` gives Premium right now. */
export const premiumNowSql = (s = 's') => `(${s}.status = 'active' AND ${s}.current_period_end > now())`;

/** SELECT-list columns for a users row aliased `alias`: its plan and subscription status. */
export function planColumns(alias = 'u'): string {
  return `COALESCE((SELECT 'premium' FROM subscriptions s WHERE s.user_id = ${alias}.id AND ${premiumNowSql()}), 'basic') AS plan,
          COALESCE((SELECT ${subscriptionStatusSql()} FROM subscriptions s WHERE s.user_id = ${alias}.id), 'none') AS subscription_status`;
}

/** WHERE condition for "users on this plan" (users aliased `alias`). */
export function planCondition(plan: PlanName, alias = 'u'): string {
  const premium = `EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = ${alias}.id AND ${premiumNowSql()})`;
  return plan === 'premium' ? premium : `NOT ${premium}`;
}

/**
 * What each plan includes, from the master plan and the mobile app as built.
 * Kept in code, not the database: a feature is either built into the app or
 * not, and an administrator can't change that from a form.
 *
 * `availability` says honestly where each one stands today.
 */
export type FeatureAvailability = 'in_app' | 'not_built' | 'not_defined';

export interface PlanFeature {
  key: string;
  plan: PlanName;
  label: string;
  description: string;
  availability: FeatureAvailability;
}

export const PLAN_FEATURES: PlanFeature[] = [
  { key: 'manual_medicines', plan: 'basic', label: 'Manual medicine entry', description: 'Add, edit and stop medicines by hand.', availability: 'in_app' },
  { key: 'reminders', plan: 'basic', label: 'Medication reminders', description: 'Notifications when a dose is due.', availability: 'in_app' },
  { key: 'prescription_photos', plan: 'basic', label: 'Prescription image storage', description: 'Keep photos of prescriptions in the app.', availability: 'in_app' },
  { key: 'history', plan: 'basic', label: 'Medicine history', description: 'Past doses: taken, skipped and missed.', availability: 'in_app' },
  { key: 'basic_reports', plan: 'basic', label: 'Basic reports', description: 'Summaries in the medicine history.', availability: 'in_app' },
  { key: 'caregiver_sharing', plan: 'basic', label: 'Caregiver sharing', description: 'Invite a caregiver and choose what they can see.', availability: 'in_app' },
  { key: 'ocr', plan: 'premium', label: 'AI prescription reading (OCR)', description: 'Read medicines from a prescription photo.', availability: 'in_app' },
  { key: 'premium_caregivers', plan: 'premium', label: 'Premium caregiver features', description: 'Extra caregiver features beyond sharing.', availability: 'not_defined' },
  { key: 'calling', plan: 'premium', label: 'Call reminders (demo)', description: 'A simulated call screen at reminder time, clearly marked as a demo. No real phone calls are made.', availability: 'in_app' },
];

/**
 * The server checks plans: AI prescription reading needs Premium
 * (src/domain/plan.ts, POST /prescriptions/:id/read). The note is shown on the
 * Plans page only while that is not the case.
 */
export const PLAN_LIMITS_ENFORCED = true;
export const PLAN_LIMITS_NOTE =
  'The mobile app does not check plans yet, so every account can use every built feature, including AI prescription reading. Premium is recorded here, but the app does not limit Basic accounts.';

/** Currencies a plan may be priced in. All have two decimal places. */
export const PLAN_CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP'] as const;
export const PLAN_PERIODS = [1, 3, 6, 12] as const;

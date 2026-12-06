/**
 * The signed-in user's plan, and what it lets them do.
 *
 * Who is Premium is decided in ONE place, src/admin/plans.ts (premiumNowSql):
 * a subscription that is active and whose end date is in the future. Premium
 * is only ever given by an administrator who has checked a payment (or given
 * complimentary days). The app can show the plan, but every Premium-only
 * action is checked here, on the server, so changing the app cannot unlock it.
 */
import { PLAN_FEATURES as APP_FEATURES, premiumNowSql, subscriptionStatusSql } from '../admin/plans.js';
import type { Queryable } from '../db.js';
import { isoOrNull } from '../db.js';
import { ApiError } from '../http/errors.js';

export type PlanCode = 'basic' | 'premium';
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'none';

/** Premium-only features, as the app names them. */
export interface PlanFeatures {
  /** AI prescription reading (OCR). Checked by POST /prescriptions/:id/read. */
  prescriptionReading: boolean;
  /** The simulated (demo) call reminder. App-only for now; listed so the app and server agree. */
  callReminders: boolean;
}
export type PlanFeature = keyof PlanFeatures;

export const PLAN_FEATURES: Record<PlanCode, PlanFeatures> = {
  basic: { prescriptionReading: false, callReminders: false },
  premium: { prescriptionReading: true, callReminders: true },
};

const DEFAULT_NAMES: Record<PlanCode, string> = { basic: 'Basic', premium: 'Premium' };

export interface UserPlan {
  code: PlanCode;
  /** The plan's display name, as set on the admin Plans page. */
  name: string;
  subscription: {
    status: SubscriptionStatus;
    /** When Premium ends (or ended). Null with no subscription. */
    periodEnd: string | null;
  };
  features: PlanFeatures;
  /**
   * False when a super administrator turned plans off: every feature is then
   * free for everyone, and the app hides plans and prices.
   */
  plansEnabled: boolean;
}

/** Every feature, for everyone, while plans are turned off. */
const ALL_FEATURES: PlanFeatures = { prescriptionReading: true, callReminders: true };

/** Postgres "table does not exist": a database where db/04 or db/05 hasn't been run. */
const missingTable = (error: unknown) => (error as { code?: string } | null)?.code === '42P01';

let warnedMissing = false;

export async function userPlan(db: Queryable, userId: string): Promise<UserPlan> {
  let code: PlanCode = 'basic';
  let status: SubscriptionStatus = 'none';
  let periodEnd: string | null = null;
  try {
    const { rows } = await db.query<{ premium: boolean; status: SubscriptionStatus; current_period_end: unknown }>(
      `SELECT ${premiumNowSql()} AS premium, ${subscriptionStatusSql()} AS status, s.current_period_end
         FROM subscriptions s WHERE s.user_id = $1`,
      [userId],
    );
    const row = rows[0];
    if (row) {
      code = row.premium ? 'premium' : 'basic';
      status = row.status;
      periodEnd = isoOrNull(row.current_period_end);
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
    // No subscriptions table yet: nobody can have Premium, so everyone is Basic
    // and Premium-only features stay off. Said once, not on every request.
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn('[carevia] db/05-subscriptions.sql has not been run: every account is treated as Basic.');
    }
  }

  let name = DEFAULT_NAMES[code];
  try {
    const { rows } = await db.query<{ name: string }>(`SELECT name FROM plans WHERE code = $1`, [code]);
    if (rows[0]?.name) name = rows[0].name;
  } catch (error) {
    if (!missingTable(error)) throw error;
  }

  const enabled = await plansEnabled(db);
  return {
    code,
    name,
    subscription: { status, periodEnd },
    features: enabled ? PLAN_FEATURES[code] : ALL_FEATURES,
    plansEnabled: enabled,
  };
}

/**
 * Whether plans are on (db/13-plan-offers-and-free-mode.sql, app_settings).
 * On by default, and on when the setting isn't set up yet.
 */
export async function plansEnabled(db: Queryable): Promise<boolean> {
  try {
    const { rows } = await db.query<{ value: unknown }>(`SELECT value FROM app_settings WHERE key = 'plans_enabled'`);
    return rows[0] ? rows[0].value !== false : true;
  } catch (error) {
    if (!missingTable(error)) throw error;
    return true;
  }
}

/** One plan as the app shows it, from the admin Plans page. */
export interface PlanSummary {
  /** "basic", "premium", or the code of another Premium offer (e.g. "premium-yearly"). */
  code: string;
  /** Basic is free; every other plan is a Premium offer and unlocks the same Premium features. */
  tier: PlanCode;
  name: string;
  description: string | null;
  /** Null for Basic (free), or while an offer's price hasn't been set. */
  price: { amountMinor: number; currency: string; periodMonths: number } | null;
  /** Selling points written by an administrator. Null before db/06-plan-benefits.sql. */
  benefits: string[] | null;
  /** What the app does on this plan. Only features built into the app are listed. */
  features: { key: string; label: string; description: string }[];
}

/**
 * Basic and every Premium offer that is shown (not hidden), for the app's plan
 * screen and upgrade message. Read-only, and holds nothing private: the same
 * facts the admin Plans page shows, minus account counts and who changed what.
 */
export async function planSummaries(db: Queryable): Promise<PlanSummary[]> {
  const features = (tier: PlanCode) =>
    APP_FEATURES.filter((f) => f.plan === tier && f.availability === 'in_app').map(({ key, label, description }) => ({ key, label, description }));
  const fallback = (code: PlanCode): PlanSummary => ({
    code,
    tier: code,
    name: DEFAULT_NAMES[code],
    description: null,
    price: null,
    benefits: null,
    features: features(code),
  });
  try {
    const { rows } = await db.query<{
      code: string;
      name: string;
      description: string | null;
      price_minor: number | null;
      currency: string;
      period_months: number | null;
      benefits: unknown;
      active: unknown;
      sort_order: unknown;
    }>(
      // to_jsonb(p): columns added by later updates (benefits: db/06; active, sort_order: db/13) are null, not an error, before they run.
      `SELECT code, name, description, price_minor, currency, period_months, to_jsonb(p) -> 'benefits' AS benefits,
              to_jsonb(p) -> 'active' AS active, to_jsonb(p) -> 'sort_order' AS sort_order
         FROM plans p`,
    );
    const order = (r: { code: string; sort_order: unknown }) =>
      r.code === 'basic' ? -2 : r.code === 'premium' ? -1 : Number(r.sort_order ?? 0);
    const shown = rows.filter((r) => r.code === 'basic' || r.active !== false).sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
    const list = shown.map((row): PlanSummary => {
      const tier: PlanCode = row.code === 'basic' ? 'basic' : 'premium';
      const priced = tier === 'premium' && row.price_minor !== null && row.period_months !== null;
      return {
        code: row.code,
        tier,
        name: row.name,
        description: row.description,
        price: priced ? { amountMinor: Number(row.price_minor), currency: row.currency, periodMonths: Number(row.period_months) } : null,
        benefits: Array.isArray(row.benefits) ? (row.benefits as string[]) : null,
        features: features(tier),
      };
    });
    if (!list.some((p) => p.code === 'basic')) list.unshift(fallback('basic'));
    return list;
  } catch (error) {
    if (!missingTable(error)) throw error;
    return [fallback('basic'), fallback('premium')];
  }
}

export const PREMIUM_REQUIRED_MESSAGES: Record<PlanFeature, string> = {
  prescriptionReading:
    'Reading medicines from a photo is a Premium feature. Your prescription is saved, and you can add its medicines yourself while looking at the photo.',
  callReminders: 'Call reminders are a Premium feature. Your normal reminders keep working on every plan.',
};

/** Throws 403 premium_required unless the user's plan includes the feature. */
export async function requirePlanFeature(db: Queryable, userId: string, feature: PlanFeature): Promise<void> {
  const plan = await userPlan(db, userId);
  if (!plan.features[feature]) throw new ApiError(403, 'premium_required', PREMIUM_REQUIRED_MESSAGES[feature]);
}

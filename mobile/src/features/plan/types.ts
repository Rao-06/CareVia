/**
 * Basic and Premium plans.
 *
 * The plan shown in the app is for display only. Every Premium-only action is
 * checked again by the server (GET /plan says what the account includes;
 * e.g. POST /prescriptions/:id/read answers 403 premium_required on Basic),
 * so changing anything in the app cannot unlock Premium.
 */

export type PlanCode = 'basic' | 'premium';

/**
 * - active: Premium is running.
 * - expired: Premium ran out without renewal.
 * - cancelled: an administrator ended Premium.
 * - none: never had Premium.
 */
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'none';

/** Premium-only features. Same names as the server's. */
export interface PlanFeatures {
  /** AI prescription reading (OCR). */
  prescriptionReading: boolean;
  /** The simulated (demo) call reminder. */
  callReminders: boolean;
}
export type PlanFeature = keyof PlanFeatures;

export interface UserPlan {
  code: PlanCode;
  /** Display name, as set on the admin dashboard's Plans page. */
  name: string;
  subscription: {
    status: SubscriptionStatus;
    /** ISO time Premium ends (or ended). Null without a subscription. */
    periodEnd: string | null;
  };
  features: PlanFeatures;
  /**
   * False when Carevia turned plans off: every feature is then free for
   * everyone and the app hides plans and prices. Older servers don't send it (on).
   */
  plansEnabled?: boolean;
}

/** One plan as the admin dashboard's Plans page describes it. */
export interface PlanSummary {
  /** "basic", "premium", or another Premium offer such as "premium-yearly". */
  code: string;
  /** Basic is free; every other plan is a Premium offer with the same Premium features. Older servers don't send it. */
  tier?: PlanCode;
  name: string;
  description: string | null;
  /** Null for Basic (free), or while an offer's price hasn't been set. */
  price: { amountMinor: number; currency: string; periodMonths: number } | null;
  /** Selling points written by Carevia. Null when the server can't list them yet. */
  benefits: string[] | null;
  /** What the app does on this plan (features built into the app only). */
  features: { key: string; label: string; description: string }[];
}

/** Basic or Premium, for any plan (older servers only send "basic" and "premium"). */
export const planTier = (plan: Pick<PlanSummary, 'code' | 'tier'>): PlanCode =>
  plan.tier ?? (plan.code === 'basic' ? 'basic' : 'premium');

/** The main Premium offer to point people at: "premium", else the first Premium offer with a price. */
export const mainPremium = (plans: PlanSummary[]): PlanSummary | undefined =>
  plans.find((p) => p.code === 'premium') ??
  plans.find((p) => planTier(p) === 'premium' && p.price) ??
  plans.find((p) => planTier(p) === 'premium');

/** The account's plan and the plans on offer (GET /plan). */
export interface PlanOverview {
  plan: UserPlan;
  plans: PlanSummary[];
}

export type PlanDataMode = 'development-preview' | 'backend';

/** Where to send money for Premium (GET /plan/payment). Set on the server, never in the app. */
export type PaymentMethod = 'bank_transfer' | 'easypaisa';
export interface PaymentAccount {
  method: PaymentMethod;
  provider: string;
  accountTitle: string;
  accountNumber: string;
}

/**
 * Payment details the patient sent: checked by a Carevia administrator, who
 * then switches Premium on (approved) or explains what was wrong (rejected).
 */
export interface PaymentRequest {
  id: string;
  method: PaymentMethod;
  transactionId: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  reviewedAt: string | null;
  /** Only for a rejected request. */
  reason: string | null;
}

export interface PaymentInfo {
  accounts: PaymentAccount[];
  latestRequest: PaymentRequest | null;
}

export interface PaymentRequestInput {
  method: PaymentMethod;
  transactionId: string;
  /** Local URI of the receipt screenshot. */
  screenshotUri: string;
  /** Which Premium offer is being paid for. */
  planCode?: string;
}

export interface PlanService {
  readonly mode: PlanDataMode;
  get(userId: string): Promise<PlanOverview>;
  /** Carevia's accounts for paying Premium, and the latest request's status. */
  getPayment(userId: string): Promise<PaymentInfo>;
  /** Sends the transaction ID and receipt screenshot. Never changes the plan by itself. */
  submitPayment(userId: string, input: PaymentRequestInput): Promise<PaymentRequest>;
  /**
   * Development preview only: switch the demo plan to try Premium screens.
   * Undefined with the real backend, where only an administrator can change
   * a plan (by recording a checked payment).
   */
  setDemoPlan?: (userId: string, code: PlanCode) => Promise<PlanOverview>;
}

export const PLAN_FEATURES: Record<PlanCode, PlanFeatures> = {
  basic: { prescriptionReading: false, callReminders: false },
  premium: { prescriptionReading: true, callReminders: true },
};

/**
 * What the app says when a Premium-only feature is not on the account's plan.
 * Same words as the server's PREMIUM_REQUIRED_MESSAGES (backend/src/domain/plan.ts).
 */
export const PREMIUM_REQUIRED_MESSAGES: Record<PlanFeature, string> = {
  prescriptionReading:
    'Reading medicines from a photo is a Premium feature. Your prescription is saved, and you can add its medicines yourself while looking at the photo.',
  callReminders: 'Call reminders are a Premium feature. Your normal reminders keep working on every plan.',
};

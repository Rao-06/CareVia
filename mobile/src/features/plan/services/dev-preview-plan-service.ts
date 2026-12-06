import {
  PLAN_FEATURES,
  type PaymentAccount,
  type PaymentRequest,
  type PlanCode,
  type PlanOverview,
  type PlanService,
  type PlanSummary,
  type UserPlan,
} from '../types';

/**
 * ⚠️ DEVELOPMENT PREVIEW ONLY: NOT A REAL SUBSCRIPTION.
 *
 * Used when the app runs without a backend. Every account starts on Basic;
 * the demo switch lets you try Premium screens. Kept in memory for this app
 * session only. No payment is taken or recorded, and nothing here is used
 * when a backend is set.
 */

const SIMULATED_DELAY_MS = 200;
const DEMO_PREMIUM_DAYS = 30;
const store = new Map<string, PlanCode>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function planFor(code: PlanCode): UserPlan {
  return {
    code,
    name: code === 'premium' ? 'Premium' : 'Basic',
    subscription:
      code === 'premium'
        ? { status: 'active', periodEnd: new Date(Date.now() + DEMO_PREMIUM_DAYS * 86_400_000).toISOString() }
        : { status: 'none', periodEnd: null },
    features: PLAN_FEATURES[code],
    plansEnabled: true,
  };
}

/**
 * Sample plan details for the preview, so the plan screen can be tried
 * without a server. With a backend these come from the admin Plans page.
 */
const PREVIEW_PLANS: PlanSummary[] = [
  {
    code: 'basic',
    name: 'Basic',
    description: 'The free plan: manage medicines by hand, with reminders and history.',
    price: null,
    benefits: [],
    features: [
      { key: 'manual_medicines', label: 'Manual medicine entry', description: 'Add, edit and stop medicines by hand.' },
      { key: 'reminders', label: 'Medication reminders', description: 'Notifications when a dose is due.' },
      { key: 'prescription_photos', label: 'Prescription image storage', description: 'Keep photos of prescriptions in the app.' },
      { key: 'history', label: 'Medicine history', description: 'Past doses: taken, skipped and missed.' },
      { key: 'caregiver_sharing', label: 'Caregiver sharing', description: 'Invite a caregiver and choose what they can see.' },
    ],
  },
  {
    code: 'premium',
    name: 'Premium',
    description: 'Everything in Basic, plus AI prescription reading.',
    price: null,
    benefits: [],
    features: [
      { key: 'ocr', label: 'AI prescription reading (OCR)', description: 'Read medicines from a prescription photo.' },
      {
        key: 'calling',
        label: 'Call reminders (demo)',
        description: 'A simulated call screen at reminder time, clearly marked as a demo. No real phone calls are made.',
      },
    ],
  },
];

const overview = (code: PlanCode): PlanOverview => ({ plan: planFor(code), plans: PREVIEW_PLANS });

/** The same accounts the server lists (backend/src/domain/payments.ts), so the screen can be tried offline. */
const PREVIEW_ACCOUNTS: PaymentAccount[] = [
  { method: 'bank_transfer', provider: 'Meezan Bank', accountTitle: 'Muhammad Ihtisham Sajjad', accountNumber: '98110107090428' },
  { method: 'easypaisa', provider: 'Easypaisa', accountTitle: 'Muhammad Ihtisham Sajjad', accountNumber: '+923177953504' },
];
/** Preview requests stay pending: nothing is sent and nobody reviews them. */
const requests = new Map<string, PaymentRequest>();

export const devPreviewPlanService: PlanService = {
  mode: 'development-preview',

  async get(userId) {
    await wait(SIMULATED_DELAY_MS);
    return overview(store.get(userId) ?? 'basic');
  },

  async getPayment(userId) {
    await wait(SIMULATED_DELAY_MS);
    return { accounts: PREVIEW_ACCOUNTS, latestRequest: requests.get(userId) ?? null };
  },

  async submitPayment(userId, input) {
    await wait(SIMULATED_DELAY_MS);
    if (requests.get(userId)?.status === 'pending') {
      throw new Error('Your earlier payment is still being checked. Carevia will update your plan soon.');
    }
    const request: PaymentRequest = {
      id: `preview-${Date.now()}`,
      method: input.method,
      transactionId: input.transactionId.trim(),
      status: 'pending',
      submittedAt: new Date().toISOString(),
      reviewedAt: null,
      reason: null,
    };
    requests.set(userId, request);
    return request;
  },

  async setDemoPlan(userId, code) {
    await wait(SIMULATED_DELAY_MS);
    store.set(userId, code);
    return overview(code);
  },
};

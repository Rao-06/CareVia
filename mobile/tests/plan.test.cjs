// Plans: the on-device preview plan service and how a plan is described.
// The real server's rules are covered by backend tests and the contract test.
const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
global.setTimeout = ((orig) => (fn) => orig(fn, 0))(setTimeout);

const types = load('src/features/plan/types.ts', {});
const svc = load('src/features/plan/services/dev-preview-plan-service.ts', { '../types': types }).devPreviewPlanService;
const date = load('src/utils/date.ts', {});
const { describePlan, formatPlanPrice } = load('src/features/plan/utils/describe-plan.ts', { '@/utils/date': date });
const { validatePaymentForm } = load('src/features/plan/logic/payment-form.ts', {});

(async () => {
  // Feature table: Basic has no Premium-only features; Premium has them all.
  assert.deepStrictEqual(types.PLAN_FEATURES.basic, { prescriptionReading: false, callReminders: false });
  assert.deepStrictEqual(types.PLAN_FEATURES.premium, { prescriptionReading: true, callReminders: true });

  // Preview: everyone starts on Basic; the demo switch is per account and labelled as preview.
  assert.strictEqual(svc.mode, 'development-preview');
  const overview = await svc.get('u1');
  const basic = overview.plan;
  assert.deepStrictEqual(overview.plans.map((p) => p.code), ['basic', 'premium']);
  assert.ok(overview.plans[1].features.some((f) => f.key === 'ocr'));
  const calling = overview.plans[1].features.find((f) => f.key === 'calling');
  assert.ok(calling && /demo/i.test(calling.label) && /No real phone calls/.test(calling.description), 'the call is labelled as a demo');
  assert.ok(types.PREMIUM_REQUIRED_MESSAGES.prescriptionReading.includes('Premium'));
  assert.ok(types.PREMIUM_REQUIRED_MESSAGES.callReminders.includes('Premium'));
  assert.deepStrictEqual([basic.code, basic.subscription.status, basic.subscription.periodEnd], ['basic', 'none', null]);
  assert.strictEqual(basic.features.prescriptionReading, false);
  const premium = (await svc.setDemoPlan('u1', 'premium')).plan;
  assert.strictEqual(premium.code, 'premium');
  assert.strictEqual(premium.features.callReminders, true);
  assert.ok(Date.parse(premium.subscription.periodEnd) > Date.now());
  assert.strictEqual((await svc.get('u1')).plan.code, 'premium', 'kept for this session');
  assert.strictEqual((await svc.get('u2')).plan.code, 'basic', 'other accounts unaffected');
  assert.strictEqual((await svc.setDemoPlan('u1', 'basic')).plan.code, 'basic');

  // Wording
  const plan = (code, status, periodEnd, name = code === 'premium' ? 'Premium' : 'Basic') => ({
    code,
    name,
    subscription: { status, periodEnd },
    features: types.PLAN_FEATURES[code],
  });
  const end = new Date(2027, 0, 3, 10, 0).toISOString();
  assert.strictEqual(describePlan(plan('basic', 'none', null)), 'Basic');
  assert.strictEqual(describePlan(plan('premium', 'active', end)), 'Premium · until 3 January 2027');
  assert.strictEqual(describePlan(plan('basic', 'expired', end)), 'Basic · Premium ended 3 January 2027');
  assert.strictEqual(describePlan(plan('basic', 'cancelled', end)), 'Basic · Premium was cancelled');
  assert.strictEqual(describePlan(plan('basic', 'none', null, 'Starter')), 'Starter', "the admin's plan name is used");
  // Prices
  assert.strictEqual(formatPlanPrice({ amountMinor: 49900, currency: 'PKR', periodMonths: 1 }), 'PKR 499 per month');
  assert.strictEqual(formatPlanPrice({ amountMinor: 450, currency: 'USD', periodMonths: 3 }), 'USD 4.50 every 3 months');
  assert.strictEqual(formatPlanPrice({ amountMinor: 1000000, currency: 'PKR', periodMonths: 12 }), 'PKR 10000 per year');

  // Paying for Premium (preview): Carevia's two accounts, one request at a time, never approved on the phone.
  const info = await svc.getPayment('pay1');
  assert.deepStrictEqual(info.accounts.map((a) => [a.method, a.provider, a.accountNumber]), [
    ['bank_transfer', 'Meezan Bank', '98110107090428'],
    ['easypaisa', 'Easypaisa', '+923177953504'],
  ]);
  assert.ok(info.accounts.every((a) => a.accountTitle === 'Muhammad Ihtisham Sajjad'));
  assert.strictEqual(info.latestRequest, null);
  const sent = await svc.submitPayment('pay1', { method: 'easypaisa', transactionId: '  TX12345 ', screenshotUri: 'file:///r.jpg' });
  assert.deepStrictEqual([sent.status, sent.transactionId, sent.method], ['pending', 'TX12345', 'easypaisa']);
  assert.strictEqual((await svc.getPayment('pay1')).latestRequest.id, sent.id);
  await assert.rejects(svc.submitPayment('pay1', { method: 'bank_transfer', transactionId: 'OTHER1', screenshotUri: 'file:///r.jpg' }), /still being checked/);
  assert.strictEqual((await svc.get('pay1')).plan.code, 'basic', 'sending a payment does not switch Premium on');
  assert.strictEqual((await svc.getPayment('pay2')).latestRequest, null, 'other accounts unaffected');

  // Payment form
  const ok = { method: 'bank_transfer', transactionId: 'FT-2026/12.04 A1', screenshotUri: 'file:///r.jpg' };
  assert.deepStrictEqual(validatePaymentForm(ok), {});
  assert.deepStrictEqual(Object.keys(validatePaymentForm({ method: null, transactionId: '', screenshotUri: null })).sort(), [
    'method',
    'screenshot',
    'transactionId',
  ]);
  assert.match(validatePaymentForm({ ...ok, transactionId: 'ab1' }).transactionId, /too short/);
  assert.match(validatePaymentForm({ ...ok, transactionId: 'x'.repeat(81) }).transactionId, /too long/);
  assert.match(validatePaymentForm({ ...ok, transactionId: '-abc1' }).transactionId, /letters, numbers/);
  assert.match(validatePaymentForm({ ...ok, transactionId: 'abc<1>' }).transactionId, /letters, numbers/);
  assert.strictEqual(validatePaymentForm({ ...ok, transactionId: '  1234  ' }).transactionId, undefined, 'spaces around are ignored');

  console.log('ALL PLAN CHECKS PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

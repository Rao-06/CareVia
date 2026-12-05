// Module 13: emailing a report is a DEMO. It prepares the email and never claims it was sent.
const assert = require('assert');
const { createLoader, instantTimers } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs: { 'expo-image-picker': {}, 'expo-secure-store': {} } });
const root = process.cwd();
instantTimers();

const B = load(resolve('@/features/reports/logic/build-report', root));
const E = load(resolve('@/features/reports/logic/report-email', root));
const { demoReportEmailService, reportEmailService } = load(resolve('@/features/reports/services/report-email-service', root));

(async () => {
  const report = B.buildReport({
    type: 'summary', range: { from: '2026-12-01', to: '2026-12-15' }, now: new Date(2026, 11, 16, 12), patientName: 'Ayesha Khan',
    ownUserId: 'p1', schedules: [], medicines: [], log: [], prescriptions: [],
  });

  // Recipient rules
  const own = 'ayesha@example.com';
  assert.deepStrictEqual(E.checkReportRecipient({ to: ' Ayesha@Example.com ', ownEmail: own, consentForOther: false }), { ok: true, to: 'Ayesha@Example.com', isOwn: true });
  let r = E.checkReportRecipient({ to: 'not-an-email', ownEmail: own, consentForOther: true });
  assert.strictEqual(r.ok, false); assert.strictEqual(r.field, 'to');
  r = E.checkReportRecipient({ to: '', ownEmail: own, consentForOther: true });
  assert.ok(!r.ok && /an email address/.test(r.message));
  r = E.checkReportRecipient({ to: 'doctor@clinic.example', ownEmail: own, consentForOther: false });
  assert.ok(!r.ok && r.field === 'consent', 'another address needs explicit agreement');
  assert.deepStrictEqual(E.checkReportRecipient({ to: 'doctor@clinic.example', ownEmail: own, consentForOther: true }), { ok: true, to: 'doctor@clinic.example', isOwn: false });

  // Subject
  assert.strictEqual(E.reportEmailSubject(report), 'Carevia — Taken / Skipped / Missed Summary (1 December 2026 to 15 December 2026 (15 days))');
  assert.ok(E.reportEmailSubject({ ...report, sample: true }).startsWith('[SAMPLE] '));

  // The service in use is the demo, which cannot deliver and never says it did
  assert.strictEqual(reportEmailService, demoReportEmailService);
  assert.strictEqual(reportEmailService.mode, 'demo');
  assert.strictEqual(reportEmailService.delivers, false);
  const prepared = await reportEmailService.prepare('ayesha@example.com', report);
  assert.strictEqual(prepared.delivered, false);
  assert.strictEqual(prepared.to, 'ayesha@example.com');
  assert.strictEqual(prepared.body, B.reportToText(report));
  assert.ok(!Number.isNaN(Date.parse(prepared.preparedAt)));

  // The screen's wording: no claim of sending
  const fs = require('fs');
  const card = fs.readFileSync('src/features/reports/components/email-report-card.tsx', 'utf8');
  assert.ok(card.includes('no email was sent') && card.includes('DEMO'));
  assert.ok(!/(email|report) (has been|was) (sent|delivered)(?! *\.)/i.test(card.replace(/no email was sent/gi, '')), 'never says it was sent');
  console.log('ALL REPORT EMAIL CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });

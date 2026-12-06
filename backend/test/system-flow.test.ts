/**
 * Whole-system journey plus a validation sweep, against PGlite (in-process PostgreSQL)
 * with every db/*.sql file loaded. Nothing leaves the computer: the AI reader and the
 * mailer are fakes, and the real database is never touched.
 *
 *   1. A patient signs up, adds a medicine with a schedule and records a dose.
 *   2. A prescription is uploaded and read; nothing is saved until the patient confirms.
 *   3. A caregiver joins with the invitation code, sees only what is shared, asks to
 *      stop helping, and the patient approves.
 *   4. An admin sets a price; the patient pays; the admin approves; Premium unlocks.
 *      The admin never sees medicines. Plans off makes everything free.
 *   5. Password reset and the "This wasn't me" link, then account deletion.
 *   6. Every endpoint is sent bad input and must answer 4xx, never 500.
 *
 * Run: npm test (or: npx tsx test/system-flow.test.ts)
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';

import { toExtraction, type PrescriptionReader } from '../src/ai/prescription-reader.js';
import { finishDueDeletions } from '../src/account-deletion.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import type { Db, Queryable } from '../src/db.js';
import type { Mailer, OutgoingEmail } from '../src/email.js';
import { schemaSql } from './schema.js';

// ---------- setup ----------

const pg = new PGlite();
for (const sql of await schemaSql()) await pg.exec(sql);
const wrap = (q: { query: PGlite['query'] }): Queryable => ({
  async query<T extends object>(sql: string, params: unknown[] = []) {
    return { rows: (await q.query<T>(sql, params as never[])).rows };
  },
});
const db: Db = { ...wrap(pg), transaction: (work) => pg.transaction((tx) => work(wrap(tx))), close: () => pg.close() };

const uploadDir = await mkdtemp(path.join(tmpdir(), 'carevia-system-'));
const config: Config = {
  PORT: 0,
  DATABASE_URL: 'pglite',
  JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
  SESSION_DAYS: 30,
  UPLOAD_DIR: uploadDir,
  MAX_UPLOAD_MB: 1,
  ANTHROPIC_API_KEY: undefined,
  GEMINI_API_KEY: undefined,
  GEMINI_MODEL: undefined,
  AI_PROVIDER: undefined,
  BREVO_API_KEY: undefined,
  EMAIL_FROM: undefined,
  EMAIL_FROM_NAME: 'Carevia',
  TRUST_PROXY: false,
  ADMIN_COOKIE_SECURE: false,
};

const fakeReader: PrescriptionReader = {
  provider: 'Fake',
  async read() {
    return {
      status: 'ok',
      extraction: toExtraction({
        isPrescription: true,
        doctorName: { value: 'Dr. Sample', confidence: 'high' },
        issuedDate: { value: '2026-11-20', confidence: 'high' },
        medicines: [
          {
            name: { value: 'Sample Rx', confidence: 'high' },
            strength: { value: '10 mg', confidence: 'high' },
            form: { value: 'tablet', confidence: 'high' },
            doseAmount: { value: '1 tablet', confidence: 'high' },
            instructions: { value: 'At night', confidence: 'low' },
          },
        ],
        warnings: [],
      }),
    };
  },
};

const outbox: OutgoingEmail[] = [];
const mailer: Mailer = {
  configured: true,
  async send(email) {
    outbox.push(email);
    return { messageId: `<sys-${outbox.length}@example.com>` };
  },
};

const servers: { close: () => void }[] = [];
async function start(withMailer: boolean) {
  const server = createApp({ config, db, reader: fakeReader, mailer: withMailer ? mailer : undefined }).listen(0);
  await new Promise((r) => server.once('listening', r));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
// The app with email (sign-up codes, notices). The admin portal runs without a mailer so
// sign-in needs no emailed code; both share one database, like the real deployment.
const app = await start(true);
const adminApp = await start(false);

type Res = { status: number; body: any; headers: Headers };
async function call(
  method: string,
  url: string,
  opts: { token?: string; json?: unknown; raw?: string; form?: FormData; cookie?: string; at?: string } = {},
): Promise<Res> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.cookie) {
    headers.cookie = opts.cookie;
    headers['x-carevia-admin'] = '1';
  }
  let body: string | FormData | undefined;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.raw !== undefined) {
    headers['content-type'] = 'application/json';
    body = opts.raw;
  } else if (opts.form) body = opts.form;
  const res = await fetch((opts.at ?? app) + url, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* html or binary */
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
const ok = (r: Res, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body;
};

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const photoForm = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'photo.png');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
};
const lastMailTo = (to: string, subject?: RegExp) =>
  [...outbox].reverse().find((e) => e.to.toLowerCase() === to.toLowerCase() && (!subject || subject.test(e.subject)));

let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// ---------- the journey ----------

try {
  console.log('\nSystem flow');

  let patient = '';
  await check('1. patient signs up with an emailed code; no session before the code', async () => {
    const reg = ok(await call('POST', '/auth/register', { json: { fullName: 'Sana Iqbal', email: 'Sana@Example.com', phone: '03005556677', password: 'Passw0rd!s', timeZone: 'UTC' } }), 201);
    assert.deepEqual(reg, { verificationRequired: true, email: 'sana@example.com' });
    assert.equal((await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'Passw0rd!s' } })).status, 403, 'unverified email cannot sign in');
    assert.equal((await call('POST', '/auth/verify-email', { json: { email: 'sana@example.com', code: '000000' } })).status, 400);
    const code = /Your verification code: (\d{6})/.exec(lastMailTo('sana@example.com', /verification code/)!.text)![1]!;
    const verified = ok(await call('POST', '/auth/verify-email', { json: { email: 'sana@example.com', code } }));
    patient = verified.token;
    assert.equal(ok(await call('GET', '/auth/me', { token: patient })).user.fullName, 'Sana Iqbal');
    assert.equal(ok(await call('GET', '/profile', { token: patient })).email, 'sana@example.com');
  });

  let medId = '';
  let scheduleId = '';
  await check('2. medicine, schedule and a recorded dose', async () => {
    const med = ok(await call('POST', '/medicines', { token: patient, json: { input: { name: 'Sample Daily', strength: '5 mg', form: 'tablet', doseAmount: '1 tablet', instructions: 'Morning', reason: null, prescribedBy: null, startDate: null, endDate: null, notes: '' } } }), 201);
    medId = med.id;
    const sch = ok(await call('PUT', `/medicines/${medId}/schedule`, { token: patient, json: { type: 'fixed', times: ['08:00'], frequency: { kind: 'daily' }, startDate: '2026-01-01', endDate: null, dueWindowMinutes: 60 } }));
    scheduleId = sch.id;
    const doseId = `${scheduleId}@2026-11-27T08:00`;
    const dose = ok(await call('PUT', `/dose-log/${encodeURIComponent(doseId)}`, { token: patient, json: { medicineId: medId, scheduleId, medicineName: 'Sample Daily', strength: '5 mg', doseAmount: '1 tablet', scheduledAt: '2026-11-27T08:00:00.000Z', action: 'taken' } }));
    assert.equal(dose.recordedBy.role, 'patient');
    assert.equal(ok(await call('GET', '/dose-log', { token: patient })).length, 1);
  });

  let rxId = '';
  await check('3. prescription: Basic cannot read it; nothing is saved without the patient', async () => {
    const rx = ok(await call('POST', '/prescriptions', { token: patient, form: photoForm({ doctorName: '', issuedDate: '', notes: '' }) }), 201);
    rxId = rx.id;
    const denied = await call('POST', `/prescriptions/${rxId}/read`, { token: patient, json: {} });
    assert.equal(denied.status, 403, 'AI reading needs Premium; changing the app cannot get around it');
    assert.equal(ok(await call('GET', '/medicines', { token: patient })).length, 1);
  });

  // --- caregiver
  let caregiver = '';
  let linkId = '';
  await check('4. caregiver joins with the code and sees only what is shared', async () => {
    const link = ok(await call('POST', '/care/links', { token: patient, json: { caregiverName: 'Usman', caregiverEmail: 'usman@example.com', relationship: 'Family member', permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } } }), 201);
    linkId = link.id;
    assert.ok(lastMailTo('usman@example.com'), 'the invitation is emailed');
    const r = ok(await call('POST', '/auth/register-caregiver', { json: { code: link.inviteCode, fullName: 'Usman Iqbal', phone: '03007778899', password: 'Passw0rd!u', timeZone: 'UTC' } }), 201);
    assert.deepEqual(r, { verificationRequired: true, email: 'usman@example.com' }, 'caregivers confirm their email too');
    const cgCode = /Your verification code: (\d{6})/.exec(lastMailTo('usman@example.com', /verification code/)!.text)![1]!;
    const signedIn = ok(await call('POST', '/auth/verify-email', { json: { email: 'usman@example.com', code: cgCode } }));
    assert.equal(signedIn.user.accountType, 'caregiver');
    caregiver = signedIn.token;
    const view = ok(await call('GET', `/care/caring/${linkId}/view`, { token: caregiver }));
    assert.ok(JSON.stringify(view).includes('Sample Daily'), 'shared medicines are visible');
    assert.equal(view.healthInfo ?? null, null, 'health info is not shared');
    // Not allowed to record doses: refused by the server, whatever the app shows.
    const doseUrl = `/care/caring/${linkId}/doses/${encodeURIComponent(`${scheduleId}@2026-11-28T08:00`)}`;
    assert.equal((await call('PUT', doseUrl, { token: caregiver, json: { action: 'taken' } })).status, 403);
    // A caregiver is not a patient: no medicines of their own, no plans.
    assert.equal((await call('POST', '/plan/payment-requests', { token: caregiver, form: photoForm({ method: 'easypaisa', transactionId: 'EP-CG-1' }) })).status, 403);
  });

  await check('5. caregiver asks to stop helping; the patient is emailed and approves', async () => {
    const before = outbox.length;
    const asked = ok(await call('POST', `/care/caring/${linkId}/leave`, { token: caregiver }), 202);
    assert.equal(asked.status, 'active', 'still helping until the patient decides');
    assert.ok(outbox.slice(before).some((e) => e.to === 'sana@example.com'), 'the patient gets an email');
    assert.equal((await call('POST', `/care/links/${linkId}/leave/approve`, { token: caregiver })).status, 404, 'only the patient decides');
    assert.equal(ok(await call('POST', `/care/links/${linkId}/leave/approve`, { token: patient })).status, 'left');
    assert.equal((await call('GET', `/care/caring/${linkId}/view`, { token: caregiver })).status, 403, 'access ends');
  });

  // --- admin and plans
  const adminEmail = 'ops@carevia.test';
  await db.query(`INSERT INTO admin_users (id, email, password_hash, full_name, role, status) VALUES ($1, $2, $3, 'Ops Admin', 'super_admin', 'active')`, [
    randomUUID(),
    adminEmail,
    await bcrypt.hash('correct horse battery staple', 4),
  ]);
  let cookie = '';
  await check('6. admin signs in; app tokens do not work on the admin portal', async () => {
    assert.equal((await call('GET', '/admin/auth/me', { at: adminApp, token: patient })).status, 401);
    const res = await fetch(`${adminApp}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-carevia-admin': '1' },
      body: JSON.stringify({ email: adminEmail, password: 'correct horse battery staple' }),
    });
    assert.equal(res.status, 200);
    cookie = res.headers.getSetCookie()[0]!.split(';')[0]!;
    assert.equal(ok(await call('GET', '/admin/auth/me', { at: adminApp, cookie })).admin.email, adminEmail);
  });

  await check('7. admin never sees private medical records', async () => {
    const users = ok(await call('GET', '/admin/users', { at: adminApp, cookie }));
    const sana = (users.users ?? users.items ?? users).find((u: any) => u.email === 'sana@example.com');
    assert.ok(sana, 'the patient is listed');
    const detail = ok(await call('GET', `/admin/users/${sana.id}`, { at: adminApp, cookie }));
    const text = JSON.stringify(detail);
    for (const secret of ['Sample Daily', 'Morning', 'password', 'password_hash']) assert.ok(!text.includes(secret), `admin user details must not include "${secret}"`);
    assert.equal((await call('GET', '/medicines', { at: adminApp, cookie })).status, 401, 'the admin cookie opens no patient data');
  });

  let requestId = '';
  await check('8. paying: no price → refused; price set → request → admin approves → Premium', async () => {
    assert.equal((await call('POST', '/plan/payment-requests', { token: patient, form: photoForm({ method: 'easypaisa', transactionId: 'EP-SYS-1' }) })).body.error.code, 'price_not_set');
    ok(await call('PATCH', '/admin/plans/premium', { at: adminApp, cookie, json: { priceMinor: 49_900, periodMonths: 1, currency: 'PKR' } }));
    const plans = ok(await call('GET', '/plan', { token: patient }));
    assert.equal(plans.plan.code, 'basic');
    assert.equal(plans.plans.find((p: any) => p.code === 'premium').price.amountMinor, 49_900, 'the patient sees the price the admin set');
    for (const bad of [{ method: 'cash', transactionId: 'EP-SYS-1' }, { method: 'easypaisa', transactionId: '' }, { method: 'easypaisa', transactionId: 'x'.repeat(300) }]) {
      assert.equal((await call('POST', '/plan/payment-requests', { token: patient, form: photoForm(bad) })).status, 400, JSON.stringify(bad));
    }
    const sent = ok(await call('POST', '/plan/payment-requests', { token: patient, form: photoForm({ method: 'easypaisa', transactionId: 'EP-SYS-1' }) }), 201);
    requestId = sent.id;
    assert.equal(ok(await call('GET', '/plan', { token: patient })).plan.code, 'basic', 'sending a request does not unlock anything');
    const today = new Date().toISOString().slice(0, 10);
    ok(await call('POST', `/admin/payment-requests/${requestId}/approve`, { at: adminApp, cookie, json: { days: 30, amountMinor: 49_900, paidOn: today } }));
    const now = ok(await call('GET', '/plan', { token: patient })).plan;
    assert.equal(now.features.prescriptionReading, true, 'Premium after approval');
  });

  await check('9. Premium reads the prescription; results wait for review, nothing auto-saved', async () => {
    const read = ok(await call('POST', `/prescriptions/${rxId}/read`, { token: patient, json: {} }));
    assert.equal(read.extraction.candidates[0].name.value, 'Sample Rx');
    assert.equal(ok(await call('GET', '/medicines', { token: patient })).length, 1, 'reading adds nothing');
    ok(await call('POST', '/medicines', { token: patient, json: { input: { name: 'Sample Rx', strength: '10 mg', form: 'tablet', doseAmount: '1 tablet', instructions: 'At night', reason: null, prescribedBy: null, startDate: null, endDate: null, notes: '' }, origin: { source: 'prescription', prescriptionId: rxId } } }), 201);
    assert.equal(ok(await call('GET', '/medicines', { token: patient })).length, 2, 'only after the patient confirms');
  });

  await check('10. plans off: everyone gets everything free, plans can not be bought; back on restores', async () => {
    const other = ok(await call('POST', '/auth/register', { json: { fullName: 'Hina Raza', email: 'hina@example.com', phone: '', password: 'Passw0rd!h', timeZone: 'UTC' } }), 201);
    assert.ok(other);
    const code = /Your verification code: (\d{6})/.exec(lastMailTo('hina@example.com', /verification code/)!.text)![1]!;
    const hina = ok(await call('POST', '/auth/verify-email', { json: { email: 'hina@example.com', code } })).token;
    assert.equal(ok(await call('GET', '/plan', { token: hina })).plan.features.prescriptionReading, false);
    ok(await call('PUT', '/admin/plans/settings', { at: adminApp, cookie, json: { plansEnabled: false } }));
    const free = ok(await call('GET', '/plan', { token: hina })).plan;
    assert.deepEqual([free.plansEnabled, free.features.prescriptionReading, free.features.callReminders], [false, true, true]);
    assert.equal((await call('POST', '/plan/payment-requests', { token: hina, form: photoForm({ method: 'easypaisa', transactionId: 'EP-SYS-2' }) })).body.error.code, 'plans_off');
    ok(await call('PUT', '/admin/plans/settings', { at: adminApp, cookie, json: { plansEnabled: true } }));
    assert.equal(ok(await call('GET', '/plan', { token: hina })).plan.features.prescriptionReading, false, 'restrictions come back');
    assert.equal(ok(await call('GET', '/plan', { token: patient })).plan.features.prescriptionReading, true, 'paid Premium is untouched');
  });

  await check('11. password reset emails a "This wasn’t me" link that secures the account', async () => {
    ok(await call('POST', '/auth/password-reset', { json: { email: 'sana@example.com' } }), 202);
    const code = /(\d{6})/.exec(lastMailTo('sana@example.com', /reset|password/i)!.text)![1]!;
    ok(await call('POST', '/auth/password-reset/confirm', { json: { email: 'sana@example.com', code, newPassword: 'Changed0ne!' } }), 204);
    assert.equal((await call('GET', '/auth/me', { token: patient })).status, 401, 'old sessions end');
    const token = /\/account\/secure\/([\w-]+)/.exec(lastMailTo('sana@example.com', /password was changed/)!.text)![1]!;
    const undo = await fetch(`${app}/account/secure/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ newPassword: 'MyOwn0ne!x', repeat: 'MyOwn0ne!x' }),
    });
    assert.equal(undo.status, 200);
    const login = ok(await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'MyOwn0ne!x' } }));
    patient = login.token;
    assert.equal((await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'Changed0ne!' } })).status, 401);
  });

  // ---------- validation sweep ----------

  await check('12. validation: bad input on every endpoint is a 4xx, never a crash', async () => {
    const junk: unknown[] = [null, [], 'text', 42, {}, { input: null }, { input: { name: 123 } }, { a: 'x'.repeat(20_000) }];
    const endpoints: [string, string][] = [
      ['PUT', '/profile'],
      ['POST', '/medicines'],
      ['PUT', `/medicines/${medId}`],
      ['PATCH', `/medicines/${medId}/status`],
      ['PUT', `/medicines/${medId}/schedule`],
      ['PUT', `/dose-log/${encodeURIComponent(`${scheduleId}@2026-11-29T08:00`)}`],
      ['PUT', `/prescriptions/${rxId}/extraction`],
      ['PATCH', `/prescriptions/${rxId}/candidates/nope`],
      ['POST', '/care/links'],
      ['PUT', `/care/links/${linkId}/permissions`],
      ['PUT', `/care/links/${linkId}/details`],
      ['POST', '/care/invites/preview'],
      ['POST', '/care/invites/accept'],
      ['PUT', '/email-preferences'],
      ['POST', '/auth/delete-account'],
    ];
    const failures: string[] = [];
    for (const [method, url] of endpoints) {
      for (const body of junk) {
        const r = await call(method, url, { token: patient, json: body });
        if (r.status < 400 || r.status >= 500) failures.push(`${method} ${url} ${JSON.stringify(body).slice(0, 40)} → ${r.status}`);
      }
      const broken = await call(method, url, { token: patient, raw: '{"not json' });
      if (broken.status !== 400) failures.push(`${method} ${url} broken JSON → ${broken.status}`);
      const anon = await call(method, url, { json: {} });
      if (anon.status !== 401) failures.push(`${method} ${url} signed out → ${anon.status}`);
    }
    // Ids that are not UUIDs, or belong to nobody.
    for (const url of ['/medicines/not-a-uuid', `/medicines/${randomUUID()}`, '/prescriptions/not-a-uuid/photo', `/care/caring/${randomUUID()}/view`, '/care/caring/xyz/view']) {
      const r = await call('GET', url, { token: patient });
      if (r.status < 400 || r.status >= 500) failures.push(`GET ${url} → ${r.status}`);
    }
    for (const url of ['/medicines/not-a-uuid', `/prescriptions/${randomUUID()}`]) {
      const r = await call('DELETE', url, { token: patient });
      if (r.status < 400 || r.status >= 500) failures.push(`DELETE ${url} → ${r.status}`);
    }
    // Public endpoints (auth limiter allows plenty for this many).
    for (const [url, body] of [
      ['/auth/register', { fullName: '', email: 'not-an-email', phone: 'abc', password: '1' }],
      ['/auth/register', { fullName: 'A'.repeat(500), email: 'a@b.co', phone: '', password: 'Passw0rd!x' }],
      ['/auth/login', { email: [], password: {} }],
      ['/auth/verify-email', { email: 'sana@example.com', code: 'abcdef' }],
      ['/auth/password-reset/confirm', { email: 'sana@example.com', code: '123', newPassword: 'x' }],
      ['/auth/invitation', { code: null }],
      ['/auth/register-caregiver', { code: 'ZZZZZZ', fullName: 'X', phone: '', password: 'short' }],
    ] as [string, unknown][]) {
      const r = await call('POST', url, { json: body });
      if (r.status < 400 || r.status >= 500) failures.push(`POST ${url} ${JSON.stringify(body).slice(0, 50)} → ${r.status}`);
    }
    // Admin portal: bad values, missing CSRF header.
    for (const [method, url, body] of [
      ['PATCH', '/admin/plans/premium', { priceMinor: -5, periodMonths: 1 }],
      ['PATCH', '/admin/plans/premium', { priceMinor: 'free', periodMonths: 1 }],
      ['POST', '/admin/plans', { name: '', priceMinor: 100, currency: 'PKR', periodMonths: 1 }],
      ['POST', '/admin/plans', { name: 'Premium <script>', priceMinor: 1e15, currency: 'XXX', periodMonths: 999 }],
      ['PUT', '/admin/plans/settings', { plansEnabled: 'yes' }],
      ['POST', `/admin/payment-requests/${requestId}/approve`, { days: 30, amountMinor: 49_900, paidOn: '2026-01-01' }],
      ['POST', `/admin/payment-requests/${randomUUID()}/reject`, { reason: 'A long enough reason for rejection.' }],
      ['POST', `/admin/payment-requests/not-a-uuid/approve`, { days: 30, amountMinor: 1, paidOn: 'yesterday' }],
      ['PATCH', `/admin/users/not-a-uuid`, { fullName: 'x' }],
    ] as [string, string, unknown][]) {
      const r = await call(method, url, { at: adminApp, cookie, json: body });
      if (r.status < 400 || r.status >= 500) failures.push(`${method} ${url} ${JSON.stringify(body).slice(0, 50)} → ${r.status}`);
    }
    const noCsrf = await fetch(`${adminApp}/admin/plans/settings`, { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ plansEnabled: false }) });
    if (noCsrf.status !== 403) failures.push(`admin PUT without CSRF header → ${noCsrf.status}`);
    assert.deepEqual(failures, [], `endpoints that accepted bad input or crashed:\n${failures.join('\n')}`);
  });

  await check('13. delete account: 10 days to change your mind; signing in restores it; then the email is free', async () => {
    assert.equal((await call('POST', '/auth/delete-account', { token: patient, json: { password: 'not-mine' } })).status, 400);
    assert.deepEqual(ok(await call('POST', '/auth/delete-account', { token: patient, json: { password: 'MyOwn0ne!x' } })), { deleted: true, deleteAfterDays: 10 });
    assert.equal((await call('GET', '/auth/me', { token: patient })).status, 401, 'signed out everywhere');
    assert.match(lastMailTo('sana@example.com', /will be deleted/)!.text, /Sign in to Carevia .* before then/);
    // Signing up again during the 10 days explains what to do.
    const again = await call('POST', '/auth/register', { json: { fullName: 'Sana New', email: 'sana@example.com', phone: '', password: 'Passw0rd!n' } });
    assert.deepEqual([again.status, again.body.error.code], [409, 'account_being_deleted']);
    assert.equal((await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'wrong-one!' } })).status, 401, 'a wrong password restores nothing');
    // Signing in with the right password brings it back, Premium and medicines included.
    const back = ok(await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'MyOwn0ne!x' } }));
    assert.equal(back.restored, true);
    assert.ok(lastMailTo('sana@example.com', /was not deleted/), 'a "welcome back" email');
    assert.equal(ok(await call('GET', '/medicines', { token: back.token })).length, 2);
    assert.equal(ok(await call('GET', '/plan', { token: back.token })).plan.features.prescriptionReading, true, 'Premium kept');

    // Delete again and let the 10 days pass.
    ok(await call('POST', '/auth/delete-account', { token: back.token, json: { password: 'MyOwn0ne!x' } }));
    assert.equal(await finishDueDeletions(db), 0, 'nothing happens before the 10 days are over');
    assert.equal(await finishDueDeletions(db, new Date(Date.now() + 11 * 86_400_000)), 1);
    assert.equal((await call('POST', '/auth/login', { json: { email: 'sana@example.com', password: 'MyOwn0ne!x' } })).status, 401, 'too late to restore');
    const old = (await db.query<{ status: string; email: string }>(`SELECT status, email FROM users WHERE full_name = 'Deleted account'`)).rows;
    assert.equal(old.length, 1);
    assert.equal(old[0]!.status, 'deleted');
    assert.ok(!old[0]!.email.includes('sana'), 'the email is released');
    const premium = await db.query<{ status: string }>(`SELECT s.status FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE u.full_name = 'Deleted account'`);
    assert.equal(premium.rows[0]!.status, 'cancelled', 'Premium ends when the deletion is final');
    const kept = await db.query(`SELECT 1 FROM medicines m JOIN users u ON u.id = m.user_id WHERE u.full_name = 'Deleted account'`);
    assert.equal(kept.rows.length, 2, 'records are kept, not erased');
    // The same email signs up as a brand-new account with nothing from before.
    ok(await call('POST', '/auth/register', { json: { fullName: 'Sana Iqbal', email: 'sana@example.com', phone: '', password: 'Passw0rd!n', timeZone: 'UTC' } }), 201);
    const code = /Your verification code: (\d{6})/.exec(lastMailTo('sana@example.com', /verification code/)!.text)![1]!;
    const fresh = ok(await call('POST', '/auth/verify-email', { json: { email: 'sana@example.com', code } })).token;
    assert.equal(ok(await call('GET', '/medicines', { token: fresh })).length, 0, 'a new, empty account');
    assert.equal(ok(await call('GET', '/plan', { token: fresh })).plan.code, 'basic');
  });

  await check('14. accounts an admin deleted are not restored by signing in', async () => {
    const r = ok(await call('POST', '/auth/login', { json: { email: 'hina@example.com', password: 'Passw0rd!h' } }));
    const id = ok(await call('GET', '/auth/me', { token: r.token })).user.id;
    ok(await call('DELETE', `/admin/users/${id}`, { at: adminApp, cookie, json: { confirmEmail: 'hina@example.com' } }));
    assert.equal((await call('POST', '/auth/login', { json: { email: 'hina@example.com', password: 'Passw0rd!h' } })).status, 401);
    assert.equal(await finishDueDeletions(db, new Date(Date.now() + 30 * 86_400_000)), 0, 'its email stays taken');
  });

  console.log(`\n${passed} system checks passed\n`);
} finally {
  for (const s of servers) s.close();
  await db.close();
  await rm(uploadDir, { recursive: true, force: true });
}

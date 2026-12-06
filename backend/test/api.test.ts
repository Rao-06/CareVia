/**
 * End-to-end API checks against a real PostgreSQL engine running in-process
 * (PGlite) with every db/*.sql schema file loaded — no external database or password
 * needed. The AI reader is replaced by a fake, so no photo is sent anywhere.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';

import { toExtraction, type PrescriptionReader } from '../src/ai/prescription-reader.js';
import { createApp } from '../src/app.js';
import type { Mailer, OutgoingEmail } from '../src/email.js';
import { schemaSql } from './schema.js';
import type { Config } from '../src/config.js';
import type { Db, Queryable } from '../src/db.js';
import { userPlan } from '../src/domain/plan.js';
import { READS_PER_HOUR } from '../src/routes/prescriptions.js';
import { sendDueReminderEmails } from '../src/reminder-emails.js';
import { zonedDateTime, zonedIsoDate } from '../src/domain/zoned-time.js';

// ---------- setup ----------

const pg = new PGlite();
for (const sql of await schemaSql()) await pg.exec(sql);

const wrap = (q: { query: PGlite['query'] }): Queryable => ({
  async query<T extends object>(sql: string, params: unknown[] = []) {
    const result = await q.query<T>(sql, params as never[]);
    return { rows: result.rows };
  },
});
const db: Db = {
  ...wrap(pg),
  transaction: (work) => pg.transaction((tx) => work(wrap(tx))),
  close: () => pg.close(),
};

const uploadDir = await mkdtemp(path.join(tmpdir(), 'carevia-test-'));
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
};

let readerCalls = 0;
const fakeReader: PrescriptionReader = {
  provider: 'Fake',
  async read() {
    readerCalls++;
    return {
      status: 'ok',
      extraction: toExtraction({
        isPrescription: true,
        doctorName: { value: 'Dr. Sample', confidence: 'high' },
        issuedDate: { value: '2026-11-20', confidence: 'low' },
        medicines: [
          {
            name: { value: 'Sample A', confidence: 'high' },
            strength: { value: '500 mg', confidence: 'high' },
            form: { value: 'tablet', confidence: 'high' },
            doseAmount: { value: '', confidence: 'high' },
            instructions: { value: 'After meals', confidence: 'low' },
          },
        ],
        warnings: [],
      }),
    };
  },
};

/** Emails "sent" by the tests: nothing leaves the computer. */
const outbox: OutgoingEmail[] = [];
const fakeMailer: Mailer = {
  configured: true,
  async send(email) {
    outbox.push(email);
    return { messageId: `<test-${outbox.length}@example.com>` };
  },
};

async function start(reader: PrescriptionReader | null, mailer?: Mailer) {
  const server = createApp({ config, db, reader, mailer }).listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const { server, base } = await start(fakeReader, fakeMailer);

type Res = { status: number; body: any };
async function call(method: string, url: string, opts: { token?: string; json?: unknown; form?: FormData } = {}): Promise<Res> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body: string | FormData | undefined;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.form) body = opts.form;
  const res = await fetch(base + url, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* binary */
  }
  return { status: res.status, body: parsed };
}
const ok = (r: Res, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body;
};

// A real 1x1 PNG.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const photoForm = (bytes: Buffer, fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'photo.png');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
};

/** Gives a user Premium (or takes it away) the way the admin dashboard records it. */
async function setPremium(email: string, state: 'active' | 'expired' | 'cancelled' | null) {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
  const userId = rows[0]!.id;
  await db.query(`DELETE FROM subscriptions WHERE user_id = $1`, [userId]);
  if (!state) return;
  const end = state === 'expired' ? "now() - interval '1 day'" : "now() + interval '30 days'";
  await db.query(
    `INSERT INTO subscriptions (user_id, status, started_at, current_period_start, current_period_end, cancelled_at)
     VALUES ($1, $2, now() - interval '40 days', now() - interval '31 days', ${end}, $3)`,
    [userId, state === 'cancelled' ? 'cancelled' : 'active', state === 'cancelled' ? new Date() : null],
  );
}

let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// ---------- tests ----------

try {
  await check('time zones: local times become the right moments', async () => {
    assert.equal(zonedDateTime(2026, 11, 28, 8, 0, 'Asia/Karachi').toISOString(), '2026-11-28T03:00:00.000Z');
    assert.equal(zonedDateTime(2026, 7, 1, 8, 0, 'America/New_York').toISOString(), '2026-07-01T12:00:00.000Z'); // summer time
    assert.equal(zonedDateTime(2026, 12, 1, 8, 0, 'America/New_York').toISOString(), '2026-12-01T13:00:00.000Z');
    assert.equal(zonedIsoDate(new Date('2026-11-28T20:30:00Z'), 'Asia/Karachi'), '2026-11-29');
  });

  await check('AI output is cleaned: blanks become unreadable, nothing is filled in', async () => {
    const e = toExtraction({
      isPrescription: true,
      doctorName: { value: '  ', confidence: 'high' },
      issuedDate: { value: '20/11/2026', confidence: 'high' },
      medicines: [
        {
          name: { value: 'Sample B', confidence: 'low' },
          strength: { value: null, confidence: 'high' },
          form: { value: null, confidence: 'high' },
          doseAmount: { value: '1 tablet', confidence: 'unreadable' },
          instructions: { value: 'Twice a day', confidence: 'low' },
        },
        { name: { value: null, confidence: 'unreadable' }, strength: { value: '5 mg', confidence: 'high' }, form: { value: null, confidence: 'unreadable' }, doseAmount: { value: null, confidence: 'unreadable' }, instructions: { value: null, confidence: 'unreadable' } },
      ],
      warnings: ['Part of the page is blurry'],
    });
    assert.deepEqual(e.doctorName, { value: null, confidence: 'unreadable' });
    assert.deepEqual(e.issuedDate, { value: null, confidence: 'unreadable' }); // not YYYY-MM-DD
    assert.equal(e.candidates.length, 1, 'row without a readable name is dropped');
    assert.deepEqual(e.candidates[0]!.strength, { value: null, confidence: 'unreadable' });
    assert.deepEqual(e.candidates[0]!.doseAmount, { value: null, confidence: 'unreadable' }, 'unreadable never keeps a value');
    assert.equal(e.candidates[0]!.name.confidence, 'low');
    assert.ok(e.warnings.some((w) => /date/.test(w)));
    const notRx = toExtraction({ ...structuredClone({ isPrescription: false, doctorName: { value: null, confidence: 'unreadable' as const }, issuedDate: { value: null, confidence: 'unreadable' as const }, medicines: [], warnings: [] }) });
    assert.match(notRx.warnings[0]!, /does not look like a prescription/);
  });

  /** Signs up the way the app does: register, then the 6-digit code from the email. */
  const codeIn = (to: string) => {
    const mail = [...outbox].reverse().find((e) => e.to.toLowerCase() === to.toLowerCase() && /verification code/.test(e.subject));
    return /Your verification code: (\d{6})/.exec(mail?.text ?? '')?.[1] ?? '';
  };
  const signUp = async (json: { fullName: string; email: string; phone: string; password: string; timeZone?: string }) => {
    const r = ok(await call('POST', '/auth/register', { json }), 201);
    assert.deepEqual(r, { verificationRequired: true, email: json.email.toLowerCase() }, 'no session before the email is confirmed');
    return ok(await call('POST', '/auth/verify-email', { json: { email: json.email, code: codeIn(json.email) } }));
  };

  // --- accounts
  let ayesha = '';
  let ali = '';
  let other = '';
  await check('register, duplicate email, login, me, wrong password, logout', async () => {
    assert.equal(ok(await call('GET', '/health')).ok, true);
    const r = await signUp({ fullName: 'Ayesha Khan', email: 'Ayesha@Example.com', phone: '03001234567', password: 'Passw0rd!x', timeZone: 'UTC' });
    assert.equal(r.user.email, 'ayesha@example.com');
    assert.ok(r.token);
    ayesha = r.token;
    assert.equal((await call('POST', '/auth/register', { json: { fullName: 'Copy', email: 'ayesha@example.com', phone: '', password: 'Passw0rd!x' } })).body.error.code, 'email_in_use');
    assert.equal((await call('POST', '/auth/login', { json: { email: 'ayesha@example.com', password: 'wrong-password' } })).status, 401);
    assert.equal((await call('POST', '/auth/login', { json: { email: 'nobody@example.com', password: 'wrong-password' } })).body.error.code, 'invalid_credentials');
    const login = ok(await call('POST', '/auth/login', { json: { email: 'AYESHA@example.com', password: 'Passw0rd!x', timeZone: 'UTC' } }));
    assert.equal(ok(await call('GET', '/auth/me', { token: login.token })).user.fullName, 'Ayesha Khan');
    ok(await call('POST', '/auth/logout', { token: login.token }), 204);
    assert.equal((await call('GET', '/auth/me', { token: login.token })).status, 401, 'signed-out token stops working');
    assert.equal((await call('GET', '/medicines')).status, 401);
    assert.equal((await call('GET', '/medicines', { token: 'not-a-jwt' })).status, 401);
    const stored = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users`);
    assert.ok(stored.rows.every((u) => u.password_hash.startsWith('$2') && !u.password_hash.includes('Passw0rd')));
    ali = (await signUp({ fullName: 'Ali Khan', email: 'ali@example.com', phone: '', password: 'Passw0rd!y', timeZone: 'Asia/Karachi' })).token;
    other = (await signUp({ fullName: 'Other Person', email: 'other@example.com', phone: '', password: 'Passw0rd!z' })).token;
    const welcome = outbox.find((e) => e.to === 'ali@example.com' && e.subject === 'Welcome to Carevia');
    assert.ok(welcome && welcome.subject === 'Welcome to Carevia' && welcome.html.includes('Ali Khan'), 'welcome email once the email is confirmed');
  });

  await check('email verification: code by email, no session until confirmed, 5 tries, sign-in waits, profile verify', async () => {
    const json = { fullName: 'New Person', email: 'new@example.com', phone: '', password: 'Passw0rd!n' };
    ok(await call('POST', '/auth/register', { json }), 201);
    const code = codeIn('new@example.com');
    assert.match(code, /^\d{6}$/, 'the code is in the email');
    const stored = await db.query<{ code_hash: string }>(`SELECT code_hash FROM email_verifications`);
    assert.ok(stored.rows.every((r) => !r.code_hash.includes(code)), 'only a hash is stored');
    // Signing in before confirming: refused, and a fresh code is emailed.
    const early = await call('POST', '/auth/login', { json: { email: json.email, password: json.password } });
    assert.deepEqual([early.status, early.body.error.code], [403, 'email_not_verified']);
    assert.equal(early.body.token, undefined);
    const wrongPassword = await call('POST', '/auth/login', { json: { email: json.email, password: 'wrong-password' } });
    assert.equal(wrongPassword.body.error.code, 'invalid_credentials', 'nothing is said about verification without the password');
    const fresh = codeIn('new@example.com');
    assert.notEqual(fresh, '');
    const verify = (c: string) => call('POST', '/auth/verify-email', { json: { email: json.email, code: c } });
    if (fresh !== code) assert.equal((await verify(code)).body.error.code, 'invalid_verification_code', 'only the newest code works');
    const wrong = fresh === '000000' ? '111111' : '000000';
    for (let i = 0; i < 3; i++) assert.equal((await verify(wrong)).body.error.code, 'invalid_verification_code');
    const done = ok(await verify(fresh));
    assert.ok(done.token);
    assert.equal(ok(await call('GET', '/profile', { token: done.token })).emailVerified, true, 'shows as verified');
    assert.equal((await verify(fresh)).status, 400, 'a code works once');
    ok(await call('POST', '/auth/login', { json: { email: json.email, password: json.password } }));
    // An account from before verification existed: signs in as before, verifies from Profile.
    const legacyId = '00000000-0000-4000-8000-00000000a11d';
    await db.query(`INSERT INTO users (id, email, password_hash, full_name, phone, time_zone) SELECT $1, 'legacy@example.com', password_hash, 'Legacy', '', 'UTC' FROM users WHERE lower(email) = 'new@example.com'`, [legacyId]);
    await db.query(`INSERT INTO profiles (user_id) VALUES ($1)`, [legacyId]);
    const legacy = ok(await call('POST', '/auth/login', { json: { email: 'legacy@example.com', password: json.password } })).token;
    assert.equal(ok(await call('POST', '/auth/email-verification', { token: legacy }), 202).emailVerified, false);
    assert.equal((await call('POST', '/auth/email-verification/confirm', { token: legacy, json: { code: '12345' } })).status, 400);
    ok(await call('POST', '/auth/email-verification/confirm', { token: legacy, json: { code: codeIn('legacy@example.com') } }));
    assert.equal(ok(await call('GET', '/profile', { token: legacy })).emailVerified, true);
    assert.equal(ok(await call('POST', '/auth/email-verification', { token: legacy })).emailVerified, true, 'already verified: nothing sent');
    // Resend: same answer for unknown addresses.
    const unknown = await call('POST', '/auth/verify-email/resend', { json: { email: 'nobody-at-all@example.com' } });
    assert.equal(unknown.status, 202);
  });

  await check('password reset: emailed 6-digit code, same answer for unknown emails, 5 tries, signs out everywhere', async () => {
    const before = (await signUp({ fullName: 'Reset Person', email: 'reset@example.com', phone: '', password: 'OldPassw0rd' })).token;
    const unknown = await call('POST', '/auth/password-reset', { json: { email: 'nobody-here@example.com' } });
    const count = outbox.length;
    const known = await call('POST', '/auth/password-reset', { json: { email: 'RESET@example.com' } });
    assert.deepEqual([unknown.status, unknown.body], [known.status, known.body], 'no way to tell which emails have accounts');
    assert.equal(known.status, 202);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(outbox.length, count + 1);
    const mail = outbox.at(-1)!;
    assert.equal(mail.to, 'reset@example.com');
    const code = /Your reset code: (\d{6})/.exec(mail.text)?.[1];
    assert.ok(code, 'the code is in the email');
    const stored = await db.query<{ code_hash: string }>(`SELECT code_hash FROM password_resets`);
    assert.ok(stored.rows.every((r) => !r.code_hash.includes(code!)), 'only a hash is stored');

    const confirm = (c: string, newPassword = 'NewPassw0rd') => call('POST', '/auth/password-reset/confirm', { json: { email: 'reset@example.com', code: c, newPassword } });
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await confirm(code!, 'short')).status, 400, 'password rules apply');
    for (let i = 0; i < 5; i++) assert.equal((await confirm(wrong)).body.error.code, 'invalid_reset_code');
    assert.equal((await confirm(code!)).body.error.code, 'reset_code_locked', 'locked after 5 wrong tries');

    ok(await call('POST', '/auth/password-reset', { json: { email: 'reset@example.com' } }), 202);
    await new Promise((r) => setTimeout(r, 20));
    const fresh = /Your reset code: (\d{6})/.exec(outbox.at(-1)!.text)![1]!;
    ok(await confirm(fresh), 204);
    assert.equal(outbox.at(-1)!.subject, 'Your Carevia password was changed');
    assert.equal((await call('GET', '/auth/me', { token: before })).status, 401, 'every old session is signed out');
    assert.equal((await confirm(fresh)).status, 400, 'a code works once');
    // The new password works (checked directly: sign-in has its own per-address limit).
    const hash = (await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE email = 'reset@example.com'`)).rows[0]!.password_hash;
    assert.ok(await bcrypt.compare('NewPassw0rd', hash) && !(await bcrypt.compare('OldPassw0rd', hash)));

    // "This wasn't me": the changed-password email carries a one-time link that undoes the change.
    const changed = outbox.at(-1)!;
    const token = /\/account\/secure\/([\w-]+)/.exec(changed.text)?.[1];
    assert.ok(token, 'the email has a "This was not me" link');
    assert.ok(changed.html.includes('This wasn’t me'), 'shown as a button');
    const pageAt = `${base}/account/secure/${token}`;
    const opened = await fetch(pageAt);
    assert.equal(opened.status, 200);
    // On plain http the form must post back over http (an https upgrade made Save do nothing).
    assert.ok(!/upgrade-insecure-requests/.test(opened.headers.get('content-security-policy') ?? ''), 'no https upgrade on http');
    assert.match(opened.headers.get('content-security-policy') ?? '', /form-action 'self'/);
    assert.match(await opened.text(), /Secure your account/);
    const post = (fields: Record<string, string>) =>
      fetch(pageAt, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
    const mismatch = await post({ newPassword: 'MyOwnPassw0rd', repeat: 'Different1' });
    assert.equal(mismatch.status, 400);
    assert.match(await mismatch.text(), /do not match/);
    assert.equal((await post({ newPassword: 'short', repeat: 'short' })).status, 400, 'too short');
    const undone = await post({ newPassword: 'MyOwnPassw0rd', repeat: 'MyOwnPassw0rd' });
    assert.equal(undone.status, 200);
    assert.match(await undone.text(), /The change was undone/);
    const open = await db.query(`SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'reset@example.com' AND s.revoked_at IS NULL`);
    assert.equal(open.rows.length, 0, 'signed out everywhere');
    const secured = (await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE email = 'reset@example.com'`)).rows[0]!.password_hash;
    assert.ok(await bcrypt.compare('MyOwnPassw0rd', secured) && !(await bcrypt.compare('NewPassw0rd', secured)), 'the changed password stops working');
    assert.equal(outbox.at(-1)!.subject, 'Your Carevia account is secure again');
    assert.ok(!/account\/secure/.test(outbox.at(-1)!.text), 'the confirmation has no new link');
    assert.equal((await fetch(pageAt)).status, 410, 'a link works once');
    assert.equal((await fetch(`${base}/account/secure/not-a-real-link-at-all-xyz`)).status, 410);

    ok(await call('POST', '/auth/password-reset', { json: { email: 'reset@example.com' } }), 202);
    assert.equal((await call('POST', '/auth/password-reset', { json: { email: 'reset@example.com' } })).status, 429, 'at most 3 codes an hour per email');
  });

  // --- profile
  await check('profile: read, update, health info, email clash', async () => {
    const p = ok(await call('GET', '/profile', { token: ayesha }));
    assert.equal(p.fullName, 'Ayesha Khan');
    assert.equal(p.avatarUri, null);
    const update = { ...p, health: { bloodGroup: 'O+', allergies: 'Penicillin', notes: '' }, dateOfBirth: '1958-03-12', address: 'Lahore' };
    const saved = ok(await call('PUT', '/profile', { token: ayesha, json: update }));
    assert.equal(saved.health.bloodGroup, 'O+');
    assert.equal(saved.dateOfBirth, '1958-03-12');
    assert.ok(saved.updatedAt);
    assert.equal((await call('PUT', '/profile', { token: ayesha, json: { ...update, email: 'ali@example.com' } })).body.error.code, 'email_in_use');
    assert.equal((await call('PUT', '/profile', { token: ayesha, json: { ...update, dateOfBirth: '1958-02-30' } })).status, 400);
    const withPhoto = ok(await call('PUT', '/profile/avatar', { token: ayesha, form: photoForm(PNG) }));
    assert.match(withPhoto.avatarUri, /^\/profile\/avatar\?v=/);
    assert.equal((await call('GET', '/profile/avatar', { token: ayesha })).status, 200);
    assert.equal((await call('PUT', '/profile/avatar', { token: ayesha, form: photoForm(Buffer.from('not an image')) })).status, 400);
    assert.equal(ok(await call('DELETE', '/profile/avatar', { token: ayesha })).avatarUri, null);
  });

  // --- medicines, schedules, dose log
  const medInput = { name: 'Sample A', strength: '500 mg', form: 'tablet', doseAmount: '1 tablet', instructions: 'After meals', reason: null, prescribedBy: null, startDate: null, endDate: null, notes: '' };
  let medId = '';
  let schedule: any;
  await check('medicines: create, list, update, stop/resume, isolation between patients', async () => {
    const m = ok(await call('POST', '/medicines', { token: ayesha, json: { input: medInput } }), 201);
    medId = m.id;
    assert.equal(m.status, 'active');
    assert.equal(m.notes, null, 'empty text is stored as null');
    assert.equal(ok(await call('GET', '/medicines', { token: ayesha })).length, 1);
    assert.equal(ok(await call('GET', '/medicines', { token: other })).length, 0, 'others cannot see it');
    assert.equal((await call('PUT', `/medicines/${medId}`, { token: other, json: medInput })).status, 404, 'others cannot change it');
    assert.equal(ok(await call('PUT', `/medicines/${medId}`, { token: ayesha, json: { ...medInput, strength: '250 mg' } })).strength, '250 mg');
    assert.equal((await call('POST', '/medicines', { token: ayesha, json: { input: { ...medInput, form: 'pill' } } })).status, 400);
    const stopped = ok(await call('PATCH', `/medicines/${medId}/status`, { token: ayesha, json: { status: 'stopped' } }));
    assert.equal(stopped.activeSince, m.activeSince, 'stopping keeps activeSince');
    await new Promise((r) => setTimeout(r, 20));
    const resumed = ok(await call('PATCH', `/medicines/${medId}/status`, { token: ayesha, json: { status: 'active' } }));
    assert.ok(resumed.activeSince > m.activeSince, 'resuming resets activeSince');
  });

  await check('schedules: save, timing change resets activeFrom, validation', async () => {
    const input = { type: 'fixed', times: ['20:00', '08:00', '08:00'], frequency: { kind: 'daily' }, startDate: '2026-11-01', endDate: null, dueWindowMinutes: 60 };
    schedule = ok(await call('PUT', `/medicines/${medId}/schedule`, { token: ayesha, json: input }));
    assert.deepEqual(schedule.times, ['08:00', '20:00'], 'sorted, no duplicates');
    const same = ok(await call('PUT', `/medicines/${medId}/schedule`, { token: ayesha, json: { ...input, dueWindowMinutes: 120 } }));
    assert.equal(same.activeFrom, schedule.activeFrom);
    assert.equal(same.id, schedule.id);
    await new Promise((r) => setTimeout(r, 20));
    const changed = ok(await call('PUT', `/medicines/${medId}/schedule`, { token: ayesha, json: { ...input, times: ['09:00'] } }));
    assert.ok(changed.activeFrom > schedule.activeFrom);
    assert.equal((await call('PUT', `/medicines/${medId}/schedule`, { token: ayesha, json: { ...input, times: ['25:00'] } })).status, 400);
    assert.equal((await call('PUT', `/medicines/${medId}/schedule`, { token: other, json: input })).status, 404);
    assert.equal(ok(await call('GET', '/schedules', { token: ayesha })).length, 1);
    schedule = changed;
  });

  await check('dose log: patient records, server sets who/when, future doses refused', async () => {
    const doseId = `${schedule.id}@2026-11-27T09:00`;
    const entry = { medicineId: medId, scheduleId: schedule.id, medicineName: 'Sample A', strength: '250 mg', doseAmount: '1 tablet', scheduledAt: '2026-11-27T09:00:00.000Z', action: 'taken' };
    const saved = ok(await call('PUT', `/dose-log/${encodeURIComponent(doseId)}`, { token: ayesha, json: { ...entry, recordedBy: { role: 'caregiver', userId: 'x', name: 'Fake' } } }));
    assert.equal(saved.recordedBy.role, 'patient', 'recorder comes from the token, not the request');
    assert.equal(saved.recordedBy.name, 'Ayesha Khan');
    const future = new Date(Date.now() + 3_600_000).toISOString();
    assert.equal((await call('PUT', `/dose-log/${encodeURIComponent(`${schedule.id}@2099-01-01T09:00`)}`, { token: ayesha, json: { ...entry, scheduledAt: future } })).status, 400);
    assert.equal((await call('PUT', `/dose-log/${encodeURIComponent(doseId)}`, { token: other, json: entry })).status, 404);
    assert.equal(ok(await call('GET', '/dose-log', { token: ayesha })).length, 1);
    ok(await call('DELETE', `/dose-log/${encodeURIComponent(doseId)}`, { token: ayesha }), 204);
    assert.equal(ok(await call('GET', '/dose-log', { token: ayesha })).length, 0);
  });

  // --- plans
  await check('plan: Basic by default; Premium only while an active subscription runs; never from the app', async () => {
    assert.equal((await call('GET', '/plan')).status, 401);
    const basic = ok(await call('GET', '/plan', { token: ayesha })).plan;
    assert.deepEqual(basic, {
      code: 'basic',
      name: 'Basic',
      subscription: { status: 'none', periodEnd: null },
      features: { prescriptionReading: false, callReminders: false },
      plansEnabled: true,
    });
    await setPremium('ayesha@example.com', 'active');
    const premium = ok(await call('GET', '/plan', { token: ayesha })).plan;
    assert.equal(premium.code, 'premium');
    assert.equal(premium.subscription.status, 'active');
    assert.ok(Date.parse(premium.subscription.periodEnd) > Date.now());
    assert.deepEqual(premium.features, { prescriptionReading: true, callReminders: true });
    assert.equal(ok(await call('GET', '/plan', { token: other })).plan.code, 'basic', 'only that user');
    await setPremium('ayesha@example.com', 'expired');
    const expired = ok(await call('GET', '/plan', { token: ayesha })).plan;
    assert.deepEqual([expired.code, expired.subscription.status], ['basic', 'expired']);
    await setPremium('ayesha@example.com', 'cancelled');
    assert.deepEqual(Object.values(ok(await call('GET', '/plan', { token: ayesha })).plan.features), [false, false]);
    // The plan name an admin set is used.
    await db.query(`UPDATE plans SET name = 'Starter' WHERE code = 'basic'`);
    assert.equal(ok(await call('GET', '/plan', { token: ayesha })).plan.name, 'Starter');
    await db.query(`UPDATE plans SET name = 'Basic' WHERE code = 'basic'`);
    // There is no way to set a plan from the app.
    assert.equal((await call('PUT', '/plan', { token: ayesha, json: { code: 'premium' } })).status, 404);
    assert.equal((await call('PATCH', '/profile', { token: ayesha, json: { plan: 'premium' } })).status, 404);
    assert.equal(ok(await call('GET', '/plan', { token: ayesha })).plan.code, 'basic');
    await setPremium('ayesha@example.com', null);
  });

  await check('plan: both plans as the admin Plans page sets them (price, benefits, built features only)', async () => {
    let { plans } = ok(await call('GET', '/plan', { token: ayesha }));
    assert.deepEqual(plans.map((p: any) => p.code), ['basic', 'premium']);
    const [basic, premium] = plans;
    assert.equal(basic.price, null, 'Basic is free');
    assert.equal(premium.price, null, 'no price until an administrator sets one');
    assert.deepEqual([basic.benefits, premium.benefits], [[], []]);
    assert.ok(basic.features.some((f: any) => f.key === 'reminders'));
    assert.deepEqual(premium.features.map((f: any) => f.key), ['ocr', 'calling'], 'only features built into the app');
    await db.query(`UPDATE plans SET price_minor = 49900, period_months = 1, benefits = '["Read prescriptions with AI"]' WHERE code = 'premium'`);
    ({ plans } = ok(await call('GET', '/plan', { token: ayesha })));
    assert.deepEqual(plans[1].price, { amountMinor: 49900, currency: 'PKR', periodMonths: 1 });
    assert.deepEqual(plans[1].benefits, ['Read prescriptions with AI']);
    assert.ok(!JSON.stringify(plans).match(/accounts|updated|admin/i), 'no counts or admin details');
    await db.query(`UPDATE plans SET price_minor = NULL, period_months = NULL, benefits = '[]' WHERE code = 'premium'`);
  });

  await check('plan: a database without the subscription tables treats everyone as Basic', async () => {
    const missing = Object.assign(new Error('relation "subscriptions" does not exist'), { code: '42P01' });
    const fake = { query: async () => { throw missing; } } as unknown as Parameters<typeof userPlan>[0];
    const warn = console.warn;
    console.warn = () => undefined;
    try {
      const plan = await userPlan(fake, '00000000-0000-0000-0000-000000000000');
      assert.deepEqual([plan.code, plan.name, plan.subscription.status, plan.features.prescriptionReading], ['basic', 'Basic', 'none', false]);
    } finally {
      console.warn = warn;
    }
  });

  // --- prescriptions
  await check('prescriptions: upload, private photo, AI read saved for review, read limit, candidates, delete', async () => {
    assert.equal((await call('POST', '/prescriptions', { token: ayesha, form: photoForm(Buffer.from('%PDF-1.4 fake')) })).status, 400);
    assert.equal((await call('POST', '/prescriptions', { token: ayesha, form: photoForm(Buffer.alloc(2 * 1024 * 1024, 1)) })).body.error.code, 'invalid_upload', 'size limit');
    const rx = ok(await call('POST', '/prescriptions', { token: ayesha, form: photoForm(PNG, { doctorName: 'Dr. Typed', issuedDate: '2026-11-20', notes: '' }) }), 201);
    assert.equal(rx.imageUri, `/prescriptions/${rx.id}/photo`);
    assert.equal(rx.doctorName, 'Dr. Typed');
    assert.equal(rx.notes, null);
    assert.equal((await call('GET', rx.imageUri, { token: ayesha })).status, 200);
    assert.equal((await call('GET', rx.imageUri, { token: other })).status, 404, 'photo is private');
    // Basic: the server refuses AI reading, without calling the reader.
    const refused = await call('POST', `/prescriptions/${rx.id}/read`, { token: ayesha });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, 'premium_required');
    assert.match(refused.body.error.message, /Premium/);
    assert.equal(readerCalls, 0, 'reader not called for Basic');
    await setPremium('ayesha@example.com', 'expired');
    assert.equal((await call('POST', `/prescriptions/${rx.id}/read`, { token: ayesha })).status, 403, 'expired Premium is Basic');
    await setPremium('ayesha@example.com', 'active');
    assert.equal((await call('POST', `/prescriptions/${rx.id}/read`, { token: other })).status, 404, "another user's prescription");
    const read = ok(await call('POST', `/prescriptions/${rx.id}/read`, { token: ayesha }));
    assert.equal(read.status, 'ok');
    assert.equal(readerCalls, 1);
    const cand = read.extraction.candidates[0];
    assert.equal(cand.status, 'pending', 'nothing is added automatically');
    assert.deepEqual(cand.doseAmount, { value: null, confidence: 'unreadable' });
    assert.equal(ok(await call('GET', '/medicines', { token: ayesha })).length, 1, 'reading does not add medicines');
    const listed = ok(await call('GET', '/prescriptions', { token: ayesha }))[0];
    assert.equal(listed.extraction.candidates.length, 1, 'extraction saved');
    const m = ok(await call('POST', '/medicines', { token: ayesha, json: { input: { ...medInput, name: 'Sample A (confirmed)' }, origin: { source: 'prescription', prescriptionId: rx.id } } }), 201);
    assert.equal(m.prescriptionId, rx.id);
    const marked = ok(await call('PATCH', `/prescriptions/${rx.id}/candidates/${cand.id}`, { token: ayesha, json: { status: 'added', medicineId: m.id } }));
    assert.equal(marked.extraction.candidates[0].status, 'added');
    assert.equal((await call('PATCH', `/prescriptions/${rx.id}/candidates/${cand.id}`, { token: other, json: { status: 'added', medicineId: null } })).status, 404);
    ok(await call('PUT', `/prescriptions/${rx.id}/extraction`, { token: ayesha, json: { ...listed.extraction, source: 'sample' } }));
    // Each reading is a paid AI call: at most READS_PER_HOUR per account (the first one is above).
    for (let i = 1; i < READS_PER_HOUR; i++) ok(await call('POST', `/prescriptions/${rx.id}/read`, { token: ayesha }));
    const callsBefore = readerCalls;
    const limited = await call('POST', `/prescriptions/${rx.id}/read`, { token: ayesha });
    assert.equal(limited.status, 429);
    assert.match(limited.body.error.message, /in the last hour/);
    assert.equal(readerCalls, callsBefore, 'the AI reader is not called once the limit is reached');
    ok(await call('DELETE', `/prescriptions/${rx.id}`, { token: ayesha }), 204);
    const meds = ok(await call('GET', '/medicines', { token: ayesha }));
    assert.equal(meds.find((x: any) => x.id === m.id).prescriptionId, null, 'medicine kept, link cleared');
    ok(await call('DELETE', `/medicines/${m.id}`, { token: ayesha }), 204);
  });

  await check('prescriptions: reading switched off says so honestly', async () => {
    const off = await start(null);
    try {
      const form = photoForm(PNG);
      const res = await fetch(`${off.base}/prescriptions`, { method: 'POST', headers: { authorization: `Bearer ${ayesha}` }, body: form });
      const rx = (await res.json()) as { id: string };
      const read = await fetch(`${off.base}/prescriptions/${rx.id}/read`, { method: 'POST', headers: { authorization: `Bearer ${ayesha}` } });
      assert.equal(read.status, 503);
      assert.equal(((await read.json()) as any).error.code, 'reader_unavailable');
    } finally {
      off.server.close();
    }
  });

  // --- caregivers
  await check('caregivers: invitations, permissions, details, data sharing, dose marking, revoke', async () => {
    assert.equal((await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Me', caregiverEmail: 'ayesha@example.com', relationship: null, permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } } })).status, 400);
    const link = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ALI@example.com', relationship: 'Family member', permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } } }), 201);
    await new Promise((r) => setTimeout(r, 20));
    const inviteMail = outbox.at(-1)!;
    assert.equal(inviteMail.to.toLowerCase(), 'ali@example.com');
    assert.ok(inviteMail.text.includes(link.inviteCode) && /Ayesha Khan invited you/.test(inviteMail.subject), 'the caregiver gets the code by email');
    assert.match(link.inviteCode, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(link.status, 'pending');
    assert.equal((await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: link.permissions } })).status, 409);
    assert.equal((await call('GET', `/care/caring/${link.id}/view`, { token: ali })).status, 403, 'pending gives no access');
    assert.match((await call('POST', '/care/invites/preview', { token: other, json: { code: link.inviteCode } })).body.error.message, /different email/);
    assert.match((await call('POST', '/care/invites/preview', { token: ayesha, json: { code: link.inviteCode } })).body.error.message, /own invitation/);
    assert.equal((await call('POST', '/care/invites/preview', { token: ali, json: { code: 'ZZZZZZ' } })).status, 404);
    const code = `${link.inviteCode.slice(0, 3).toLowerCase()} ${link.inviteCode.slice(3)}`;
    assert.equal(ok(await call('POST', '/care/invites/preview', { token: ali, json: { code } })).patientName, 'Ayesha Khan');
    const accepted = ok(await call('POST', '/care/invites/accept', { token: ali, json: { code } }));
    assert.equal(accepted.status, 'active');
    assert.equal(accepted.inviteCode, null);
    assert.equal((await call('POST', '/care/invites/accept', { token: ali, json: { code } })).status, 409, 'a caregiver account helps one person');
    assert.equal(ok(await call('GET', '/care/caring', { token: ali })).length, 1);
    assert.equal(ok(await call('GET', '/auth/me', { token: ali })).user.accountType, 'caregiver', 'an account with nothing of its own becomes a caregiver account');
    assert.equal(ok(await call('GET', '/auth/me', { token: ayesha })).user.accountType, 'patient');
    assert.match(
      (await call('POST', '/care/links', { token: ali, json: { caregiverName: 'Someone', caregiverEmail: 'someone@example.com', relationship: null, permissions: link.permissions } })).body.error.message,
      /cannot invite caregivers/,
    );

    // Make a dose that is due now: schedule a time 10 minutes ago (patient zone is UTC) and backdate start times.
    const now = new Date();
    const past = new Date(now.getTime() - 10 * 60_000);
    const sameDay = past.getUTCDate() === now.getUTCDate();
    const hhmm = `${String(past.getUTCHours()).padStart(2, '0')}:${String(past.getUTCMinutes()).padStart(2, '0')}`;
    ok(await call('PUT', `/medicines/${medId}/schedule`, { token: ayesha, json: { type: 'fixed', times: [hhmm], frequency: { kind: 'daily' }, startDate: '2026-01-01', endDate: null, dueWindowMinutes: 60 } }));
    await db.query(`UPDATE schedules SET active_from = now() - interval '2 days'`);
    await db.query(`UPDATE medicines SET active_since = now() - interval '2 days'`);

    let view = ok(await call('GET', `/care/caring/${link.id}/view`, { token: ali }));
    assert.equal(view.medicines.length, 1);
    assert.equal(view.health, null, 'health not shared → not sent');
    assert.ok(Array.isArray(view.todayDoses));
    assert.equal((await call('GET', `/care/caring/${link.id}/view`, { token: other })).status, 403);
    assert.equal((await call('PUT', `/care/links/${link.id}/permissions`, { token: ali, json: link.permissions })).status, 404, 'caregiver cannot change own access');
    assert.equal((await call('GET', `/care/links/${link.id}/events`, { token: ali })).status, 404);

    if (sameDay) {
      const dose = view.todayDoses.find((d: any) => d.scheduledAt <= now.toISOString());
      assert.ok(dose, 'expected a due dose');
      const doseUrl = `/care/caring/${link.id}/doses/${encodeURIComponent(dose.id)}`;
      assert.equal((await call('PUT', doseUrl, { token: ali, json: { action: 'taken' } })).status, 403, 'needs permission');
      ok(await call('PUT', `/care/links/${link.id}/permissions`, { token: ayesha, json: { viewMedicines: false, viewTodayDoses: true, recordDoses: true, viewHealthInfo: true } }));
      view = ok(await call('GET', `/care/caring/${link.id}/view`, { token: ali }));
      assert.equal(view.medicines, null);
      assert.deepEqual(view.health, { bloodGroup: 'O+', allergies: 'Penicillin', notes: '' });
      ok(await call('PUT', doseUrl, { token: ali, json: { action: 'taken' } }), 204);
      assert.equal((await call('PUT', doseUrl, { token: ali, json: { action: 'skipped' } })).status, 409, 'already marked');
      const log = ok(await call('GET', '/dose-log', { token: ayesha }));
      assert.deepEqual(log[0].recordedBy, { role: 'caregiver', userId: accepted.caregiverUserId, name: 'Ali' });
      // Caregiver cannot undo the patient's own record.
      ok(await call('PUT', `/dose-log/${encodeURIComponent(dose.id)}`, { token: ayesha, json: { medicineId: medId, scheduleId: dose.scheduleId, medicineName: dose.medicineName, strength: dose.strength, doseAmount: dose.doseAmount, scheduledAt: dose.scheduledAt, action: 'taken' } }));
      assert.equal((await call('DELETE', doseUrl, { token: ali })).status, 403);
      ok(await call('DELETE', `/dose-log/${encodeURIComponent(dose.id)}`, { token: ayesha }), 204);
      ok(await call('PUT', doseUrl, { token: ali, json: { action: 'skipped' } }), 204);
      ok(await call('DELETE', doseUrl, { token: ali }), 204);
      assert.equal(ok(await call('GET', '/dose-log', { token: ayesha })).length, 0);
    } else {
      console.log('    (dose-marking checks skipped: too close to midnight UTC)');
    }

    // Details: only the patient changes the name and relationship; the email stays fixed.
    const detailsUrl = `/care/links/${link.id}/details`;
    assert.equal((await call('PUT', detailsUrl, { token: ali, json: { caregiverName: 'Boss', relationship: null } })).status, 404, 'caregiver cannot rename themselves');
    assert.equal((await call('PUT', detailsUrl, { token: other, json: { caregiverName: 'Xavier', relationship: null } })).status, 404, 'other users cannot');
    assert.equal((await call('PUT', detailsUrl, { token: ayesha, json: { caregiverName: 'A', relationship: null } })).status, 400, 'name too short');
    const renamed = ok(await call('PUT', detailsUrl, { token: ayesha, json: { caregiverName: '  Ali Raza ', relationship: 'Brother', caregiverEmail: 'evil@example.com' } }));
    assert.deepEqual([renamed.caregiverName, renamed.relationship, renamed.caregiverEmail, renamed.status], ['Ali Raza', 'Brother', 'ali@example.com', 'active']);
    assert.deepEqual(renamed.permissions, ok(await call('GET', '/care/links', { token: ayesha })).find((l: any) => l.id === link.id).permissions, 'permissions untouched');
    assert.equal(ok(await call('PUT', detailsUrl, { token: ayesha, json: { caregiverName: 'Ali Raza', relationship: '' } })).relationship, null, 'relationship can be cleared');

    const events = ok(await call('GET', `/care/links/${link.id}/events`, { token: ayesha }));
    assert.ok(events.some((e: any) => e.type === 'invited') && events.some((e: any) => e.type === 'accepted'));
    for (let i = 1; i < events.length; i++) assert.ok(events[i - 1].at >= events[i].at, 'newest first');

    const revoked = ok(await call('POST', `/care/links/${link.id}/revoke`, { token: ayesha }));
    assert.equal(revoked.status, 'revoked');
    assert.equal((await call('GET', `/care/caring/${link.id}/view`, { token: ali })).status, 403, 'access ends immediately');
    assert.equal((await call('PUT', `/care/links/${link.id}/details`, { token: ayesha, json: { caregiverName: 'Ali', relationship: null } })).status, 409, 'no edits after access ends');
    assert.equal(ok(await call('GET', '/care/caring', { token: ali })).length, 0);

    // Decline, cancel and expiry
    const again = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: link.permissions } }), 201);
    ok(await call('POST', '/care/invites/decline', { token: ali, json: { code: again.inviteCode } }), 204);
    const third = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: link.permissions } }), 201);
    assert.equal(ok(await call('POST', `/care/links/${third.id}/revoke`, { token: ayesha })).status, 'cancelled');
    const fourth = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: link.permissions } }), 201);
    await db.query(`UPDATE care_links SET invite_expires_at = now() - interval '1 minute' WHERE id = $1`, [fourth.id]);
    assert.equal((await call('POST', '/care/invites/accept', { token: ali, json: { code: fourth.inviteCode } })).status, 410);
    const statuses = ok(await call('GET', '/care/links', { token: ayesha })).map((l: any) => l.status).sort();
    assert.deepEqual(statuses, ['cancelled', 'declined', 'expired', 'revoked']);
  });

  await check('caregiver suggestions: nothing is added until the patient keeps it; removed photos are deleted', async () => {
    const perms = { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false };
    for (const l of ok(await call('GET', '/care/links', { token: ayesha }))) {
      if (l.caregiverEmail === 'ali@example.com' && (l.status === 'pending' || l.status === 'active')) ok(await call('POST', `/care/links/${l.id}/revoke`, { token: ayesha }));
    }
    const invite = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: perms } }), 201);
    const link = ok(await call('POST', '/care/invites/accept', { token: ali, json: { code: invite.inviteCode } }));
    const base = `/care/caring/${link.id}`;
    const medCount = async () => ok(await call('GET', '/medicines', { token: ayesha })).length;
    const before = await medCount();

    const view = ok(await call('GET', `${base}/view`, { token: ali }));
    assert.ok(Array.isArray(view.upcomingDoses), 'upcoming doses for reminders on the caregiver phone');

    const input = { name: 'Vitamin D', strength: '1000 IU', form: 'tablet', doseAmount: '1', instructions: null, reason: null, prescribedBy: null, startDate: null, endDate: null, notes: null };
    const suggested = ok(await call('POST', `${base}/suggestions/medicine`, { token: ali, json: { input } }), 201);
    assert.equal(suggested.status, 'pending');
    assert.equal(await medCount(), before, 'nothing is added before the patient decides');
    assert.equal((await call('POST', `${base}/suggestions/medicine`, { token: other, json: { input } })).status, 403);

    const pending = ok(await call('GET', '/care/suggestions', { token: ayesha }));
    assert.deepEqual(pending.map((x: any) => [x.kind, x.medicine?.name, x.caregiverName]), [['medicine', 'Vitamin D', 'Ali']]);
    assert.equal((await call('POST', `/care/suggestions/${suggested.id}/keep`, { token: ali })).status, 404, 'only the patient decides');
    assert.equal((await call('POST', `/care/suggestions/${suggested.id}/keep`, { token: other })).status, 404);
    const kept = ok(await call('POST', `/care/suggestions/${suggested.id}/keep`, { token: ayesha }));
    assert.equal(kept.kind, 'medicine');
    assert.equal(await medCount(), before + 1);
    const added = ok(await call('GET', '/medicines', { token: ayesha })).find((m: any) => m.id === kept.id);
    assert.match(added.notes, /Suggested by Ali/);
    assert.equal((await call('POST', `/care/suggestions/${suggested.id}/keep`, { token: ayesha })).status, 409, 'decided once');

    // A prescription photo: removed → nothing added, the photo is deleted.
    const rxCount = async () => ok(await call('GET', '/prescriptions', { token: ayesha })).length;
    const rxBefore = await rxCount();
    const photo = ok(await call('POST', `${base}/suggestions/prescription`, { token: ali, form: photoForm(PNG, { notes: 'From the clinic' }) }), 201);
    assert.equal((await call('GET', `/care/suggestions/${photo.id}/photo`, { token: ayesha })).status, 200);
    assert.equal((await call('GET', `/care/suggestions/${photo.id}/photo`, { token: other })).status, 404);
    ok(await call('POST', `/care/suggestions/${photo.id}/remove`, { token: ayesha }), 204);
    assert.equal(await rxCount(), rxBefore);
    assert.equal((await call('GET', `/care/suggestions/${photo.id}/photo`, { token: ayesha })).status, 404, 'photo gone');
    // Kept → it becomes the patient's prescription.
    const photo2 = ok(await call('POST', `${base}/suggestions/prescription`, { token: ali, form: photoForm(PNG) }), 201);
    assert.equal(ok(await call('POST', `/care/suggestions/${photo2.id}/keep`, { token: ayesha })).kind, 'prescription');
    assert.equal(await rxCount(), rxBefore + 1);

    const mine = ok(await call('GET', `${base}/suggestions`, { token: ali }));
    assert.deepEqual(mine.map((x: any) => x.status).sort(), ['kept', 'kept', 'removed']);
    const events = ok(await call('GET', `/care/links/${link.id}/events`, { token: ayesha }));
    assert.ok(events.some((e: any) => e.type === 'suggestion_kept') && events.some((e: any) => e.type === 'suggestion_removed'));
    assert.equal((await call('POST', '/plan/payment-requests', { token: ali, form: photoForm(PNG, { method: 'easypaisa', transactionId: 'ABC123456' }) })).status, 403, 'no plans for caregivers');
    ok(await call('POST', `/care/links/${link.id}/revoke`, { token: ayesha }));
  });

  await check('caregiver signs up with the invitation code; one person per caregiver; sees schedules and prescriptions', async () => {
    const perms = { viewMedicines: true, viewTodayDoses: true, recordDoses: true, viewHealthInfo: false };
    const invite = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Bilal', caregiverEmail: 'bilal@example.com', relationship: 'Son', permissions: perms } }), 201);
    assert.equal((await call('POST', '/auth/invitation', { json: { code: 'ZZZZZZ' } })).status, 404);
    const info = ok(await call('POST', '/auth/invitation', { json: { code: invite.inviteCode.toLowerCase() } }));
    assert.equal(info.patientName, 'Ayesha Khan');
    assert.equal(info.email, 'bilal@example.com');
    assert.equal(info.accountExists, false);
    const r = ok(await call('POST', '/auth/register-caregiver', { json: { code: invite.inviteCode, fullName: 'Bilal Khan', phone: '03001112222', password: 'Passw0rd!x', timeZone: 'UTC' } }), 201);
    assert.deepEqual(r, { verificationRequired: true, email: 'bilal@example.com' });
    const signedIn = ok(await call('POST', '/auth/verify-email', { json: { email: 'bilal@example.com', code: codeIn('bilal@example.com') } }));
    assert.equal(signedIn.user.accountType, 'caregiver');
    const bilal = signedIn.token;
    const [link] = ok(await call('GET', '/care/caring', { token: bilal }));
    assert.equal(link.patientName, 'Ayesha Khan', 'linked by signing up');
    assert.equal((await call('POST', '/auth/invitation', { json: { code: invite.inviteCode } })).status, 404, 'code used up');

    const view = ok(await call('GET', `/care/caring/${link.id}/view`, { token: bilal }));
    assert.ok(Array.isArray(view.schedules) && Array.isArray(view.prescriptions));
    if (view.prescriptions[0]) assert.equal((await call('GET', view.prescriptions[0].imageUri, { token: bilal })).status, 200);
    if (view.prescriptions[0]) assert.equal((await call('GET', view.prescriptions[0].imageUri, { token: other })).status, 403);

    // A second invitation is refused: a caregiver account helps one person.
    const second = ok(await call('POST', '/care/links', { token: other, json: { caregiverName: 'Bilal', caregiverEmail: 'bilal@example.com', relationship: null, permissions: perms } }), 201);
    assert.equal((await call('POST', '/care/invites/accept', { token: bilal, json: { code: second.inviteCode } })).status, 409);
    assert.equal((await call('POST', '/care/invites/preview', { token: bilal, json: { code: second.inviteCode } })).status, 409);
    // An existing email can't sign up again with a code.
    const third = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Other', caregiverEmail: 'ali@example.com', relationship: null, permissions: perms } }), 201);
    assert.equal(ok(await call('POST', '/auth/invitation', { json: { code: third.inviteCode } })).accountExists, true);
    assert.equal((await call('POST', '/auth/register-caregiver', { json: { code: third.inviteCode, fullName: 'X Y', phone: '03001112223', password: 'Passw0rd!x' } })).status, 409);
    for (const id of [link.id, third.id]) ok(await call('POST', `/care/links/${id}/revoke`, { token: ayesha }));
    ok(await call('POST', `/care/links/${second.id}/revoke`, { token: other }));
  });

  await check('time zone follows the phone (X-Time-Zone), invalid zones ignored', async () => {
    const tz = async () => (await db.query<{ time_zone: string }>(`SELECT time_zone FROM users WHERE email = 'ayesha@example.com'`)).rows[0]!.time_zone;
    const withZone = (zone: string) => fetch(`${base}/medicines`, { headers: { authorization: `Bearer ${ayesha}`, 'x-time-zone': zone } });
    assert.equal((await withZone('Asia/Karachi')).status, 200);
    assert.equal(await tz(), 'Asia/Karachi');
    assert.equal((await withZone('Not/AZone')).status, 200);
    assert.equal(await tz(), 'Asia/Karachi', 'invalid zone ignored');
    await withZone('UTC');
    assert.equal(await tz(), 'UTC');
  });

  await check('report email: own address, others only with consent, built from text, limited per day; off without Brevo', async () => {
    const report = { title: 'Medication Adherence Report', period: '1 – 30 November 2026', text: 'Taken: 20' + String.fromCharCode(10) + 'Missed: <b>2</b>' };
    assert.deepEqual(ok(await call('GET', '/reports/email', { token: ayesha })), { configured: true });
    assert.equal((await call('POST', '/reports/email', { json: { to: 'ayesha@example.com', ...report } })).status, 401);

    const mine = ok(await call('POST', '/reports/email', { token: ayesha, json: { to: 'AYESHA@example.com', ...report } }));
    assert.equal(mine.subject, 'Carevia report: Medication Adherence Report');
    assert.ok(mine.messageId && mine.sentAt);
    const sent = outbox.at(-1)!;
    assert.equal(sent.to, 'AYESHA@example.com');
    assert.match(sent.text, /Here is the report you made/);
    assert.ok(sent.html.includes('&lt;b&gt;2&lt;/b&gt;') && !sent.html.includes('<b>2</b>'), 'report text is escaped, never sent as HTML');

    const pdf = Buffer.from('%PDF-1.4 test report').toString('base64');
    const withPdf = ok(await call('POST', '/reports/email', { token: ayesha, json: { to: 'ayesha@example.com', ...report, pdfBase64: pdf } }));
    assert.equal(withPdf.attachedPdf, true);
    assert.deepEqual(outbox.at(-1)!.attachments, [{ name: 'Carevia - Medication Adherence Report.pdf', contentBase64: pdf }]);
    assert.match(outbox.at(-1)!.text, /attached as a PDF/);
    const notPdf = await call('POST', '/reports/email', { token: ayesha, json: { to: 'ayesha@example.com', ...report, pdfBase64: Buffer.from('<html>').toString('base64') } });
    assert.deepEqual([notPdf.status, notPdf.body.error.code], [400, 'invalid_pdf']);

    const other = { to: 'doctor@example.com', ...report };
    const refused = await call('POST', '/reports/email', { token: ayesha, json: other });
    assert.deepEqual([refused.status, refused.body.error.code], [400, 'consent_required']);
    ok(await call('POST', '/reports/email', { token: ayesha, json: { ...other, consentForOther: true } }));
    assert.match(outbox.at(-1)!.text, /chose to share this Carevia report with you/);
    assert.equal((await call('POST', '/reports/email', { token: ayesha, json: { to: 'not-an-email', ...report } })).status, 400);

    // 3 sent so far (own, with PDF, shared with consent); refused ones don't count.
    for (let i = 3; i < 10; i++) ok(await call('POST', '/reports/email', { token: ayesha, json: { to: 'ayesha@example.com', ...report } }));
    assert.equal((await call('POST', '/reports/email', { token: ayesha, json: { to: 'ayesha@example.com', ...report } })).status, 429, '10 a day');

    // Without BREVO_API_KEY / EMAIL_FROM the server says so instead of pretending.
    const off = await start(null);
    try {
      const get = await fetch(`${off.base}/reports/email`, { headers: { authorization: `Bearer ${ali}` } });
      assert.deepEqual(await get.json(), { configured: false });
      const post = await fetch(`${off.base}/reports/email`, {
        method: 'POST',
        headers: { authorization: `Bearer ${ali}`, 'content-type': 'application/json' },
        body: JSON.stringify({ to: 'ali@example.com', ...report }),
      });
      assert.deepEqual([post.status, ((await post.json()) as any).error.code], [503, 'email_not_configured']);
    } finally {
      off.server.close();
    }
  });

  await check('reminder emails: off by default, once per due dose, never for marked doses; off without Brevo', async () => {
    const token = (await signUp({ fullName: 'Remind Me', email: 'remind@example.com', phone: '', password: 'Passw0rd!r', timeZone: 'UTC' })).token;
    assert.deepEqual(ok(await call('GET', '/email-preferences', { token })), { doseReminders: false, available: true, email: 'remind@example.com' });
    const med = ok(await call('POST', '/medicines', { token, json: { input: { ...medInput, name: 'Remindol' } } }), 201);
    // A dose a few minutes from now, so it is after the schedule starts.
    const at = new Date(Math.ceil((Date.now() + 3 * 60_000) / 60_000) * 60_000);
    const hhmm = at.toISOString().slice(11, 16);
    const sched = ok(await call('PUT', `/medicines/${med.id}/schedule`, { token, json: { type: 'fixed', times: [hhmm], frequency: { kind: 'daily' }, startDate: at.toISOString().slice(0, 10), endDate: null, dueWindowMinutes: 60 } }));
    const due = new Date(at.getTime() + 60_000);
    const mine = () => outbox.filter((e) => e.to === 'remind@example.com' && e.subject.startsWith('Carevia reminder'));

    assert.equal(await sendDueReminderEmails(db, fakeMailer, due), 0);
    assert.equal(mine().length, 0, 'nothing until the patient turns it on');
    assert.equal(ok(await call('PUT', '/email-preferences', { token, json: { doseReminders: true } })).doseReminders, true);
    assert.equal(await sendDueReminderEmails(db, fakeMailer, new Date(at.getTime() - 60_000)), 0, 'not before the dose time');
    assert.equal(await sendDueReminderEmails(db, fakeMailer, due), 1);
    assert.equal(await sendDueReminderEmails(db, fakeMailer, new Date(due.getTime() + 60_000)), 0, 'once per dose');
    assert.equal(mine().length, 1);
    assert.match(mine()[0]!.subject, /Remindol at /);
    assert.equal((await db.query(`SELECT * FROM dose_reminder_emails`)).rows.length, 1);

    // A dose already marked is not emailed.
    await db.query(`DELETE FROM dose_reminder_emails`);
    const doseId = `${sched.id}@${at.toISOString().slice(0, 16)}`;
    await db.query(`INSERT INTO dose_log (user_id, dose_id, medicine_id, schedule_id, medicine_name, scheduled_at, action, recorded_at, recorded_by_role, recorded_by_user_id, recorded_by_name)
      SELECT id, $1, $2, $3, 'Remindol', $4, 'taken', now(), 'patient', id, full_name FROM users WHERE email = 'remind@example.com'`, [doseId, med.id, sched.id, at.toISOString()]);
    assert.equal(await sendDueReminderEmails(db, fakeMailer, due), 0, 'marked doses are not emailed');

    assert.equal(await sendDueReminderEmails(db, fakeMailer, new Date(at.getTime() + 30 * 60_000)), 0, 'not late, e.g. after a restart');
    ok(await call('PUT', '/email-preferences', { token, json: { doseReminders: false } }));
    assert.equal((await call('PUT', '/email-preferences', { token, json: { doseReminders: 'yes' } })).status, 400);

    const off = await start(null);
    try {
      const put = await fetch(`${off.base}/email-preferences`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ doseReminders: true }) });
      assert.equal(put.status, 503);
      const offMailer: Mailer = { configured: false, send: async () => assert.fail('not sent') };
      assert.equal(await sendDueReminderEmails(db, offMailer, due), 0);
    } finally {
      off.server.close();
    }
  });

  await check('caregivers: emailed about new medicines and times, and at the patient’s dose times when turned on', async () => {
    // Sign-ups on a fresh server: the earlier checks used up this server's sign-up allowance.
    const fresh = await start(fakeReader, fakeMailer);
    const post = async (url: string, json: unknown) => {
      const r = await fetch(fresh.base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) });
      return { status: r.status, body: (await r.json()) as any };
    };
    let mom = '';
    let omar = '';
    const perms = { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false };
    let invite: any;
    try {
      ok(await post('/auth/register', { fullName: 'Zara Malik', email: 'zara@example.com', phone: '', password: 'Passw0rd!z', timeZone: 'UTC' }), 201);
      mom = ok(await post('/auth/verify-email', { email: 'zara@example.com', code: codeIn('zara@example.com') })).token;
      invite = ok(await call('POST', '/care/links', { token: mom, json: { caregiverName: 'Omar', caregiverEmail: 'omar@example.com', relationship: 'Son', permissions: perms } }), 201);
      ok(await post('/auth/register-caregiver', { code: invite.inviteCode, fullName: 'Omar Malik', phone: '', password: 'Passw0rd!o', timeZone: 'UTC' }), 201);
      omar = ok(await post('/auth/verify-email', { email: 'omar@example.com', code: codeIn('omar@example.com') })).token;
    } finally {
      fresh.server.close();
    }
    const toOmar = () => outbox.filter((e) => e.to === 'omar@example.com');
    const settle = () => new Promise((r) => setTimeout(r, 30));

    const med = ok(await call('POST', '/medicines', { token: mom, json: { input: { ...medInput, name: 'Caredol' } } }), 201);
    await settle();
    assert.ok(toOmar().some((e) => /Zara added a medicine: Caredol/.test(e.subject)), 'told about the new medicine');
    const at = new Date(Math.ceil((Date.now() + 3 * 60_000) / 60_000) * 60_000);
    ok(await call('PUT', `/medicines/${med.id}/schedule`, { token: mom, json: { type: 'fixed', times: [at.toISOString().slice(11, 16)], frequency: { kind: 'daily' }, startDate: at.toISOString().slice(0, 10), endDate: null, dueWindowMinutes: 60 } }));
    await settle();
    assert.ok(toOmar().some((e) => /Caredol: times set/.test(e.subject)), 'told about the times');

    const due = new Date(at.getTime() + 60_000);
    const doseMails = () => toOmar().filter((e) => /time for Zara's medicine/.test(e.subject));
    await sendDueReminderEmails(db, fakeMailer, due);
    assert.equal(doseMails().length, 0, 'off until the caregiver turns reminder emails on');
    ok(await call('PUT', '/email-preferences', { token: omar, json: { doseReminders: true } }));
    await sendDueReminderEmails(db, fakeMailer, due);
    await sendDueReminderEmails(db, fakeMailer, new Date(due.getTime() + 60_000));
    assert.equal(doseMails().length, 1, 'once per dose');
    assert.match(doseMails()[0]!.text, /Caredol/);

    // Without "See my medicines" the caregiver hears nothing about new medicines, and dose emails don't name them.
    ok(await call('PUT', `/care/links/${invite.id}/permissions`, { token: mom, json: { ...perms, viewMedicines: false } }));
    const before = toOmar().length;
    ok(await call('POST', '/medicines', { token: mom, json: { input: { ...medInput, name: 'Secretol' } } }), 201);
    await settle();
    assert.equal(toOmar().length, before);
    ok(await call('PUT', '/email-preferences', { token: omar, json: { doseReminders: false } }));

    // Stopping is a request: the patient is emailed and decides; access stays until then.
    const toZara = () => outbox.filter((e) => e.to === 'zara@example.com');
    const asked = ok(await call('POST', `/care/caring/${invite.id}/leave`, { token: omar }), 202);
    assert.deepEqual([asked.status, typeof asked.leaveRequestedAt], ['active', 'string']);
    await settle();
    assert.ok(toZara().some((e) => /Omar wants to stop being your caregiver/.test(e.subject)), 'the patient is told');
    ok(await call('GET', `/care/caring/${invite.id}/view`, { token: omar }), 200);
    assert.ok(ok(await call('GET', '/care/links', { token: mom })).find((l: any) => l.id === invite.id).leaveRequestedAt);
    assert.equal(ok(await call('POST', `/care/links/${invite.id}/leave/decline`, { token: mom })).leaveRequestedAt, null);
    await settle();
    assert.ok(toOmar().some((e) => /would like you to keep helping/.test(e.subject)));
    ok(await call('POST', `/care/caring/${invite.id}/leave`, { token: omar }), 202);
    assert.equal(ok(await call('POST', `/care/caring/${invite.id}/leave/cancel`, { token: omar })).leaveRequestedAt, null, 'the caregiver can change their mind');
    assert.equal((await call('POST', `/care/links/${invite.id}/leave/approve`, { token: mom })).status, 409, 'nothing to approve');
    ok(await call('POST', `/care/caring/${invite.id}/leave`, { token: omar }), 202);
    assert.equal((await call('POST', `/care/links/${invite.id}/leave/approve`, { token: omar })).status, 404, 'only the patient decides');
    assert.equal(ok(await call('POST', `/care/links/${invite.id}/leave/approve`, { token: mom })).status, 'left');
    assert.equal((await call('GET', `/care/caring/${invite.id}/view`, { token: omar })).status, 403, 'access ended');
    const events = ok(await call('GET', `/care/links/${invite.id}/events`, { token: mom })).map((e: any) => e.type);
    assert.ok(events.includes('leave_requested') && events.includes('leave_declined') && events.includes('left'));

    // Deleting your own account: password needed; then signed out everywhere and can't sign in.
    assert.equal((await call('POST', '/auth/delete-account', { token: mom, json: { password: 'wrong-password' } })).status, 400);
    ok(await call('GET', '/auth/me', { token: mom }));
    assert.deepEqual(ok(await call('POST', '/auth/delete-account', { token: mom, json: { password: 'Passw0rd!z' } })), { deleted: true, deleteAfterDays: 10 });
    assert.equal((await call('GET', '/auth/me', { token: mom })).status, 401);
    const status = await db.query<{ status: string }>(`SELECT status FROM users WHERE email = 'zara@example.com'`);
    assert.equal(status.rows[0]!.status, 'deleted', 'closed, not erased');
    assert.ok((await db.query(`SELECT 1 FROM medicines m JOIN users u ON u.id = m.user_id WHERE u.email = 'zara@example.com'`)).rows.length > 0, 'records kept');
    await settle();
    assert.ok(toZara().some((e) => /account will be deleted/.test(e.subject)));
  });

  await check('unknown or malformed ids are rejected cleanly', async () => {
    assert.equal((await call('PUT', '/medicines/not-a-uuid', { token: ayesha, json: medInput })).status, 400);
    assert.equal((await call('GET', '/care/caring/not-a-uuid/view', { token: ali })).status, 403);
    assert.equal((await call('GET', '/nowhere', { token: ayesha })).status, 404);
    const broken = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
    assert.equal(broken.status, 400);
  });

  console.log(`\nALL ${passed} BACKEND CHECKS PASSED`);
} finally {
  server.close();
  await db.close();
  await rm(uploadDir, { recursive: true, force: true });
}

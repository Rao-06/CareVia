/**
 * Admin dashboard checks (Module 4: admin sign-in and authorisation), against
 * a real PostgreSQL engine in-process (PGlite) with db/01-schema.sql and
 * db/02-admin.sql loaded. No external database or password needed.
 *
 * Run: npm test (runs after the patient API checks)
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';

import { createApp } from '../src/app.js';
import type { Mailer, OutgoingEmail } from '../src/email.js';
import { schemaSql } from './schema.js';
import { csvCell } from '../src/admin/reports-routes.js';
import { hashToken } from '../src/admin/session.js';
import { loadConfig, type Config } from '../src/config.js';
import type { Db, Queryable } from '../src/db.js';

// ---------- setup ----------

const pg = new PGlite();
for (const sql of await schemaSql()) await pg.exec(sql);

const wrap = (q: { query: PGlite['query'] }): Queryable => ({
  async query<T extends object>(sql: string, params: unknown[] = []) {
    return { rows: (await q.query<T>(sql, params as never[])).rows };
  },
});
const db: Db = { ...wrap(pg), transaction: (work) => pg.transaction((tx) => work(wrap(tx))), close: () => pg.close() };

const baseConfig: Config = {
  PORT: 0,
  DATABASE_URL: 'pglite',
  JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256-signing',
  SESSION_DAYS: 30,
  UPLOAD_DIR: await mkdtemp(path.join(tmpdir(), 'carevia-admin-test-')),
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

const servers: { close: () => void }[] = [];
async function start(config: Config = baseConfig, mailer?: Mailer) {
  const server = createApp({ config, db, reader: null, mailer }).listen(0);
  await new Promise((r) => server.once('listening', r));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const base = await start();

type Res = { status: number; body: any; setCookie: string[] };
async function call(
  method: string,
  url: string,
  opts: { cookie?: string; bearer?: string; json?: unknown; csrf?: boolean; at?: string } = {},
): Promise<Res> {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.csrf !== false) headers['x-carevia-admin'] = '1';
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch((opts.at ?? base) + url, { method, headers, body: opts.json === undefined ? undefined : JSON.stringify(opts.json) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: res.headers.getSetCookie() };
}
const expect = (r: Res, status: number) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body;
};
/** "carevia_admin=abc; Path=/; HttpOnly…" → "carevia_admin=abc" */
const cookieFrom = (r: Res) => {
  const first = r.setCookie[0];
  assert.ok(first, 'expected a Set-Cookie header');
  return first.split(';')[0]!;
};

const PASSWORD = 'correct horse battery staple';
async function createAdmin(email: string, role = 'super_admin', status = 'active') {
  const id = randomUUID();
  await db.query(`INSERT INTO admin_users (id, email, password_hash, full_name, role, status) VALUES ($1, $2, $3, $4, $5, $6)`, [
    id,
    email,
    await bcrypt.hash(PASSWORD, 4),
    'Test Admin',
    role,
    status,
  ]);
  return id;
}
const audit = async (action: string) =>
  (await db.query<{ result: string; admin_email: string | null; details: Record<string, unknown> }>(
    `SELECT result, admin_email, details FROM admin_audit_log WHERE action = $1 ORDER BY id`,
    [action],
  )).rows;

let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// ---------- tests ----------

try {
  console.log('\nAdmin dashboard');
  const adminId = await createAdmin('admin@carevia.test');

  await check('admin routes refuse requests without an admin session', async () => {
    expect(await call('GET', '/admin/auth/me'), 401);
    expect(await call('GET', '/admin/dashboard'), 401);
    expect(await call('GET', '/admin/auth/me', { cookie: 'carevia_admin=made-up-token' }), 401);
  });

  await check('a patient sign-in never grants admin access', async () => {
    const reg = expect(
      await call('POST', '/auth/register', { json: { fullName: 'Pat Ient', email: 'pat@example.com', phone: '', password: 'patient-pass-1' } }),
      201,
    );
    expect(await call('GET', '/admin/auth/me', { bearer: reg.token }), 401);
    expect(await call('GET', '/admin/dashboard', { bearer: reg.token }), 401);
    // A patient's email and password don't work at the admin sign-in either.
    expect(await call('POST', '/admin/auth/login', { json: { email: 'pat@example.com', password: 'patient-pass-1' } }), 401);
  });

  await check('sign-in without the admin header is blocked (CSRF)', async () => {
    const r = expect(await call('POST', '/admin/auth/login', { csrf: false, json: { email: 'admin@carevia.test', password: PASSWORD } }), 403);
    assert.equal(r.error.code, 'csrf_failed');
  });

  await check('wrong password and unknown email get the same answer, and are audited', async () => {
    const wrong = expect(await call('POST', '/admin/auth/login', { json: { email: 'admin@carevia.test', password: 'nope' } }), 401);
    const unknown = expect(await call('POST', '/admin/auth/login', { json: { email: 'nobody@carevia.test', password: 'nope' } }), 401);
    assert.deepEqual(wrong, unknown);
    const failures = (await audit('admin.login')).filter((e) => e.result === 'failure');
    assert.deepEqual(
      failures.map((e) => e.details.reason),
      ['unknown_email', 'wrong_password', 'unknown_email'], // the patient attempt, then these two
    );
    assert.ok(failures.every((e) => !JSON.stringify(e).includes('nope')), 'passwords are never logged');
  });

  let cookie = '';
  await check('correct sign-in sets a secure, script-proof session cookie', async () => {
    const r = await call('POST', '/admin/auth/login', { json: { email: 'ADMIN@carevia.test', password: PASSWORD } });
    const body = expect(r, 200);
    assert.deepEqual(Object.keys(body.admin).sort(), ['email', 'fullName', 'id', 'lastLoginAt', 'role']);
    assert.equal(body.admin.role, 'super_admin');
    const set = r.setCookie[0]!;
    assert.match(set, /^carevia_admin=[\w-]{43}; /);
    assert.match(set, /HttpOnly/);
    assert.match(set, /SameSite=Strict/);
    assert.match(set, /Path=\//);
    assert.doesNotMatch(JSON.stringify(body), /token|password|hash/i, 'the token is only in the cookie');
    cookie = cookieFrom(r);

    const token = cookie.split('=')[1]!;
    const stored = await db.query<{ token_hash: string }>(`SELECT token_hash FROM admin_sessions WHERE admin_id = $1`, [adminId]);
    assert.equal(stored.rows[0]?.token_hash, hashToken(token));
    assert.ok(!stored.rows.some((s) => s.token_hash === token), 'the raw token is never stored');
    assert.equal((await audit('admin.login')).at(-1)?.result, 'success');
  });

  await check('the session cookie identifies the admin', async () => {
    const me = expect(await call('GET', '/admin/auth/me', { cookie }), 200);
    assert.equal(me.admin.email, 'admin@carevia.test');
    assert.equal(me.admin.lastLoginAt, null); // no earlier sign-in
  });

  await check('an admin cookie means nothing to the patient API', async () => {
    expect(await call('GET', '/profile', { cookie }), 401);
    expect(await call('GET', '/medicines', { cookie }), 401);
  });

  await check('unknown admin addresses are 404 for a signed-in admin', async () => {
    expect(await call('GET', '/admin/does-not-exist', { cookie }), 404);
  });

  await check('sessions end after the idle limit and at expiry', async () => {
    const idle = cookieFrom(await call('POST', '/admin/auth/login', { json: { email: 'admin@carevia.test', password: PASSWORD } }));
    await db.query(`UPDATE admin_sessions SET last_seen_at = now() - interval '31 minutes' WHERE token_hash = $1`, [hashToken(idle.split('=')[1]!)]);
    const r = await call('GET', '/admin/auth/me', { cookie: idle });
    expect(r, 401);
    assert.match(r.setCookie[0] ?? '', /Max-Age=0/, 'the dead cookie is cleared');

    const old = cookieFrom(await call('POST', '/admin/auth/login', { json: { email: 'admin@carevia.test', password: PASSWORD } }));
    await db.query(`UPDATE admin_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1`, [hashToken(old.split('=')[1]!)]);
    expect(await call('GET', '/admin/auth/me', { cookie: old }), 401);
  });

  await check('lastLoginAt shows the previous sign-in', async () => {
    const me = expect(await call('GET', '/admin/auth/me', { cookie }), 200);
    assert.ok(me.admin.lastLoginAt, 'an earlier session exists now');
  });

  await check('signing out ends the session for good', async () => {
    const r = await call('POST', '/admin/auth/logout', { cookie });
    expect(r, 204);
    assert.match(r.setCookie[0] ?? '', /Max-Age=0/);
    expect(await call('GET', '/admin/auth/me', { cookie }), 401);
    assert.equal((await audit('admin.logout')).length, 1);
  });

  await check('sign-out without the admin header is blocked (CSRF)', async () => {
    const c = cookieFrom(await call('POST', '/admin/auth/login', { json: { email: 'admin@carevia.test', password: PASSWORD } }));
    expect(await call('POST', '/admin/auth/logout', { cookie: c, csrf: false }), 403);
    expect(await call('GET', '/admin/auth/me', { cookie: c }), 200);
  });

  await check('disabling an admin ends their sessions and blocks sign-in', async () => {
    const otherId = await createAdmin('second@carevia.test', 'admin');
    const c = cookieFrom(await call('POST', '/admin/auth/login', { json: { email: 'second@carevia.test', password: PASSWORD } }));
    expect(await call('GET', '/admin/auth/me', { cookie: c }), 200);
    await db.query(`UPDATE admin_users SET status = 'disabled' WHERE id = $1`, [otherId]);
    expect(await call('GET', '/admin/auth/me', { cookie: c }), 401);
    const denied = expect(await call('POST', '/admin/auth/login', { json: { email: 'second@carevia.test', password: PASSWORD } }), 401);
    assert.equal(denied.error.code, 'invalid_credentials', 'same answer as a wrong password');
    assert.equal((await audit('admin.login')).at(-1)?.result, 'denied');
  });

  await check('the audit log cannot be changed or deleted', async () => {
    await assert.rejects(db.query(`UPDATE admin_audit_log SET result = 'success'`), /append-only/);
    await assert.rejects(db.query(`DELETE FROM admin_audit_log`), /append-only/);
    await assert.rejects(db.query(`TRUNCATE admin_audit_log`), /append-only/);
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM admin_audit_log`);
    assert.ok(rows[0]!.n > 0);
  });

  await check('with HTTPS cookies on, the cookie is Secure and __Host- prefixed', async () => {
    const secureBase = await start({ ...baseConfig, ADMIN_COOKIE_SECURE: true });
    const r = await call('POST', '/admin/auth/login', { at: secureBase, json: { email: 'admin@carevia.test', password: PASSWORD } });
    expect(r, 200);
    assert.match(r.setCookie[0]!, /^__Host-carevia_admin=/);
    assert.match(r.setCookie[0]!, /; Secure/);
  });

  // ---------- Module 5: dashboard · Module 6: user management ----------
  console.log('\nDashboard and user management');

  // A fresh server: the sign-in limiter above has been used up by design.
  const app = await start();
  const signIn = async (email: string) =>
    cookieFrom(await call('POST', '/admin/auth/login', { at: app, json: { email, password: PASSWORD } }));
  const superCookie = await signIn('admin@carevia.test');
  await createAdmin('plain@carevia.test', 'admin');
  const plainCookie = await signIn('plain@carevia.test');
  const as = (cookie: string) => (method: string, url: string, json?: unknown, csrf = true) => call(method, url, { at: app, cookie, json, csrf });
  const sup = as(superCookie);
  const plain = as(plainCookie);

  // Patients with real medical data, which must never reach an admin.
  const register = async (fullName: string, email: string) =>
    expect(await call('POST', '/auth/register', { at: app, json: { fullName, email, phone: '0300', password: 'patient-pass-1' } }), 201);
  const ayesha = await register('Ayesha Khan', 'ayesha@example.com');
  const bilal = await register('Bilal Ahmed', 'bilal@example.com');
  const chen = await register('Chen Wei', 'chen@example.com');
  const SECRET_MED = 'Zyloprexatin';
  const patientCall = (token: string, method: string, url: string, json?: unknown) =>
    fetch(app + url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(json ? { 'content-type': 'application/json' } : {}) },
      body: json ? JSON.stringify(json) : undefined,
    });
  assert.equal(
    (
      await patientCall(ayesha.token, 'POST', '/medicines', {
        input: { name: SECRET_MED, strength: '10 mg', form: 'tablet', doseAmount: null, instructions: null, reason: 'private reason', prescribedBy: null, startDate: null, endDate: null, notes: null },
      })
    ).status,
    201,
  );
  const invite = (await (
    await patientCall(ayesha.token, 'POST', '/care/links', {
      caregiverName: 'Bilal Ahmed',
      caregiverEmail: 'bilal@example.com',
      relationship: 'Brother',
      permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false },
    })
  ).json()) as { id: string; inviteCode: string };
  assert.equal((await patientCall(bilal.token, 'POST', '/care/invites/accept', { code: invite.inviteCode })).status, 200);

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const daysAgo = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
  const assertNoMedicalData = (body: unknown) => {
    const text = JSON.stringify(body);
    for (const banned of [SECRET_MED, 'private reason', 'medicine', 'prescription', 'dose', 'health', 'allerg', 'password', 'hash', 'token']) {
      assert.ok(!text.toLowerCase().includes(banned.toLowerCase()), `admin response must not contain "${banned}"`);
    }
  };

  await check('dashboard: totals, plans, caregivers and honest "not available" figures', async () => {
    const d = expect(await sup('GET', `/admin/dashboard?from=${daysAgo(29)}&to=${today}&tz=Asia/Karachi`), 200);
    assert.deepEqual(d.range, { from: daysAgo(29), to: today, tz: 'Asia/Karachi', granularity: 'day' });
    // pat@example.com (earlier) + the three above
    assert.deepEqual(
      { total: d.accounts.total, active: d.accounts.active, deactivated: d.accounts.deactivated, new: d.accounts.newInRange, prev: d.accounts.newInPreviousRange },
      { total: 4, active: 4, deactivated: 0, new: 4, prev: 0 },
    );
    assert.ok(!('signedInInRange' in d.accounts), 'the dashboard no longer counts sign-ins');
    assert.deepEqual([d.plans.basic, d.plans.premium, d.plans.subscriptionsAvailable], [4, 0, true]);
    assert.deepEqual([d.subscriptions.activePremium, d.subscriptions.expiredPremium], [0, 0]);
    assert.deepEqual([d.sales.verifiedRevenue, d.sales.subscriptionSales, d.sales.currency], [0, 0, 'PKR'], 'no payments recorded: no revenue');
    assert.deepEqual(
      [d.caregivers.accounts, d.caregivers.activeConnections, d.caregivers.pendingInvites, d.caregivers.newConnectionsInRange],
      [1, 1, 0, 1],
    );
    assert.equal(d.series.registrations.length, 30);
    assert.equal(d.series.registrations.at(-1).bucket, today);
    assert.equal(d.series.registrations.reduce((n: number, p: { count: number }) => n + p.count, 0), 4);
    assert.equal(d.series.connections.at(-1).count, 1);
    assert.equal(d.series.caregiverAccounts.at(-1).count, 1);
    assertNoMedicalData(d);
  });

  await check('dashboard: monthly buckets, and bad ranges are refused', async () => {
    const d = expect(await sup('GET', `/admin/dashboard?from=${daysAgo(89)}&to=${today}&tz=Asia/Karachi&granularity=month`), 200);
    assert.ok(d.series.registrations.every((p: { bucket: string }) => p.bucket.endsWith('-01')), 'month buckets start on the 1st');
    assert.equal(d.series.registrations.reduce((n: number, p: { count: number }) => n + p.count, 0), 4);
    expect(await sup('GET', `/admin/dashboard?to=${today}`), 400);
    expect(await sup('GET', `/admin/dashboard?from=${today}&to=${daysAgo(1)}`), 400);
    expect(await sup('GET', `/admin/dashboard?from=${daysAgo(1)}&to=${today}&tz=Mars/Olympus`), 400);
    expect(await sup('GET', `/admin/dashboard?from=2020-01-01&to=${today}`), 400);
    expect(await sup('GET', `/admin/dashboard?from=${daysAgo(1)}&to=${today}&granularity=hour`), 400);
  });

  await check('patients and signed-out visitors cannot reach admin data', async () => {
    expect(await call('GET', `/admin/dashboard?from=${today}&to=${today}`, { at: app, bearer: ayesha.token }), 401);
    expect(await call('GET', '/admin/users', { at: app, bearer: ayesha.token }), 401);
    expect(await call('GET', '/admin/users', { at: app }), 401);
  });

  await check('users list: account fields only, sorted and paged', async () => {
    const r = expect(await sup('GET', '/admin/users?sort=name&dir=asc&pageSize=10'), 200);
    assert.equal(r.total, 4);
    assert.deepEqual(
      r.items.map((u: { fullName: string }) => u.fullName),
      ['Ayesha Khan', 'Bilal Ahmed', 'Chen Wei', 'Pat Ient'],
    );
    assert.deepEqual(Object.keys(r.items[0]).sort(), ['email', 'fullName', 'id', 'lastLoginAt', 'plan', 'registeredAt', 'status', 'subscriptionStatus']);
    assert.ok(r.items[0].lastLoginAt, 'last sign-in comes from sessions');
    assert.equal(r.items[0].plan, 'basic');
    assertNoMedicalData(r);

    const page2 = expect(await sup('GET', '/admin/users?sort=name&dir=asc&pageSize=10&page=2'), 200);
    assert.deepEqual([page2.items.length, page2.total], [0, 4]);
    const desc = expect(await sup('GET', '/admin/users?sort=name&dir=desc'), 200);
    assert.equal(desc.items[0].fullName, 'Pat Ient');
  });

  await check('users list: search and filters, with unsafe input handled safely', async () => {
    const find = async (qs: string) => expect(await sup('GET', `/admin/users?${qs}`), 200);
    assert.deepEqual((await find('search=AYES')).items.map((u: { email: string }) => u.email), ['ayesha@example.com']);
    assert.equal((await find('search=example.com')).total, 4);
    assert.equal((await find('search=%25')).total, 0, '% is a literal character, not a wildcard');
    assert.equal((await find('search=_')).total, 0);
    assert.equal((await find(`search=${encodeURIComponent("'; DROP TABLE users; --")}`)).total, 0);
    assert.equal((await find('plan=basic')).total, 4);
    assert.equal((await find('plan=premium')).total, 0);
    assert.equal((await find('status=active')).total, 4);
    assert.equal((await find(`registeredFrom=${today}&registeredTo=${today}&tz=Asia/Karachi`)).total, 4);
    assert.equal((await find(`registeredTo=${daysAgo(1)}&tz=Asia/Karachi`)).total, 0);
    expect(await sup('GET', '/admin/users?sort=password_hash'), 400);
    expect(await sup('GET', '/admin/users?pageSize=7'), 400);
    expect(await sup('GET', '/admin/users?status=admin'), 400);
    expect(await sup('GET', `/admin/users?registeredFrom=${today}&registeredTo=${daysAgo(3)}`), 400);
  });

  await check('user details: one account, unknown ids are 404', async () => {
    const u = expect(await sup('GET', `/admin/users/${ayesha.user.id}`), 200);
    assert.deepEqual([u.fullName, u.phone, u.status, u.deletedAt], ['Ayesha Khan', '0300', 'active', null]);
    assertNoMedicalData(u);
    expect(await sup('GET', '/admin/users/not-a-uuid'), 404);
    expect(await sup('GET', `/admin/users/${randomUUID()}`), 404);
  });

  await check('editing a user: validated, unique email, audited without values', async () => {
    expect(await sup('PATCH', `/admin/users/${chen.user.id}`, { fullName: 'Chen Wei Li', email: 'chen@example.com', phone: '0300' }, false), 403);
    expect(await sup('PATCH', `/admin/users/${chen.user.id}`, { fullName: 'C', email: 'chen@example.com', phone: '' }), 400);
    expect(await sup('PATCH', `/admin/users/${chen.user.id}`, { fullName: 'Chen Wei', email: 'not-an-email', phone: '' }), 400);
    expect(await sup('PATCH', `/admin/users/${chen.user.id}`, { fullName: 'Chen Wei', email: 'AYESHA@example.com', phone: '0300' }), 409);
    const u = expect(await plain('PATCH', `/admin/users/${chen.user.id}`, { fullName: 'Chen Wei Li', email: 'chen@example.com', phone: '0311' }), 200);
    assert.deepEqual([u.fullName, u.phone], ['Chen Wei Li', '0311']);
    const entries = await audit('user.update');
    assert.deepEqual(entries.map((e) => e.result), ['failure', 'success']);
    assert.equal(entries.at(-1)!.details.fields, 'fullName,phone');
    assert.ok(!JSON.stringify(entries).includes('0311'), 'new values are not copied into the audit log');
  });

  await check('deactivating signs the user out everywhere and blocks sign-in; reactivating restores it', async () => {
    const chenSees = async () => (await patientCall(chen.token, 'GET', '/profile')).status;
    assert.equal(await chenSees(), 200);
    const d = expect(await plain('POST', `/admin/users/${chen.user.id}/deactivate`), 200);
    assert.equal(d.status, 'deactivated');
    assert.equal(await chenSees(), 401, 'the existing phone session stops working');
    const login = expect(await call('POST', '/auth/login', { at: app, json: { email: 'chen@example.com', password: 'patient-pass-1' } }), 403);
    assert.equal(login.error.code, 'account_deactivated');
    expect(await plain('POST', `/admin/users/${chen.user.id}/deactivate`), 409);
    assert.equal(expect(await sup('GET', '/admin/users?status=deactivated'), 200).total, 1);
    const dash = expect(await sup('GET', `/admin/dashboard?from=${today}&to=${today}&tz=Asia/Karachi`), 200);
    assert.deepEqual([dash.accounts.active, dash.accounts.deactivated], [3, 1]);

    expect(await plain('POST', `/admin/users/${chen.user.id}/reactivate`), 200);
    expect(await plain('POST', `/admin/users/${chen.user.id}/reactivate`), 409);
    expect(await call('POST', '/auth/login', { at: app, json: { email: 'chen@example.com', password: 'patient-pass-1' } }), 200);
    assert.deepEqual((await audit('user.deactivate')).length + (await audit('user.reactivate')).length, 2);
  });

  await check('caregiver connections: both directions, statuses and dates, no medical data', async () => {
    // Chen was signed out everywhere by the deactivation above: sign in again.
    const chenToken = expect(await call('POST', '/auth/login', { at: app, json: { email: 'chen@example.com', password: 'patient-pass-1' } }), 200).token as string;
    // Chen invites someone without an account, and an older invitation lapsed.
    const dana = (await (
      await patientCall(chenToken, 'POST', '/care/links', {
        caregiverName: 'Dana Malik',
        caregiverEmail: 'dana@example.com',
        relationship: '',
        permissions: { viewMedicines: true, viewTodayDoses: false, recordDoses: false, viewHealthInfo: false },
      })
    ).json()) as { id: string; inviteCode: string };
    const old = (await (
      await patientCall(chenToken, 'POST', '/care/links', {
        caregiverName: 'Eve Old',
        caregiverEmail: 'eve@example.com',
        relationship: 'Friend',
        permissions: { viewMedicines: false, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false },
      })
    ).json()) as { id: string; inviteCode: string };
    await db.query(`UPDATE care_links SET invite_expires_at = now() - interval '1 hour' WHERE id = $1`, [old.id]);
    // A dose event whose text names a medicine: it must never reach an admin.
    await db.query(`INSERT INTO care_events (id, link_id, patient_user_id, type, description) VALUES ($1, $2, $3, 'dose_recorded', $4)`, [
      randomUUID(),
      invite.id,
      ayesha.user.id,
      `Bilal recorded ${SECRET_MED} 10 mg as taken.`,
    ]);

    const a = expect(await plain('GET', `/admin/users/${ayesha.user.id}/caregivers`), 200);
    assert.deepEqual(a.caringFor, []);
    assert.equal(a.caregivers.length, 1);
    const link = a.caregivers[0];
    assert.deepEqual(
      [link.id, link.person.userId, link.person.name, link.person.accountStatus, link.relationship, link.status],
      [invite.id, bilal.user.id, 'Bilal Ahmed', 'active', 'Brother', 'active'],
    );
    assert.ok(link.invitedAt && link.acceptedAt);
    assert.equal(link.endedAt, null);
    assert.deepEqual(link.history.map((e: { type: string }) => e.type), ['invited', 'accepted'], 'dose activity is left out');

    const b = expect(await sup('GET', `/admin/users/${bilal.user.id}/caregivers`), 200);
    assert.deepEqual(b.caregivers, []);
    assert.deepEqual([b.caringFor.length, b.caringFor[0].person.userId, b.caringFor[0].person.name], [1, ayesha.user.id, 'Ayesha Khan']);

    const c = expect(await sup('GET', `/admin/users/${chen.user.id}/caregivers`), 200);
    // Not yet accepted, but the invited email belongs to an account: show which.
    const toChenLink = expect(await call('POST', '/care/links', { at: app, bearer: ayesha.token, json: {
      caregiverName: 'Chen', caregiverEmail: 'chen@example.com', relationship: 'Friend',
      permissions: { viewMedicines: false, viewTodayDoses: false, recordDoses: false, viewHealthInfo: false },
    } }), 201);
    const toChen = expect(await sup('GET', `/admin/users/${ayesha.user.id}/caregivers`), 200).caregivers.find((l: { status: string }) => l.status === 'pending');
    assert.deepEqual([toChen.id, toChen.person.userId, toChen.person.name], [toChenLink.id, chen.user.id, 'Chen Wei Li']);
    expect(await call('POST', `/care/links/${toChenLink.id}/revoke`, { at: app, bearer: ayesha.token }), 200);
    const byId = Object.fromEntries(c.caregivers.map((l: { id: string }) => [l.id, l]));
    assert.deepEqual(
      [byId[dana.id].status, byId[dana.id].person.userId, byId[dana.id].person.email, byId[dana.id].relationship],
      ['pending', null, 'dana@example.com', null],
    );
    assert.ok(byId[dana.id].inviteExpiresAt);
    assert.deepEqual([byId[old.id].status, byId[old.id].inviteExpiresAt], ['expired', null], 'a lapsed invitation is reported as expired');
    assert.ok(byId[old.id].endedAt);
    const stored = await db.query<{ status: string }>(`SELECT status FROM care_links WHERE id = $1`, [old.id]);
    assert.equal(stored.rows[0]!.status, 'pending', 'looking does not change anything');

    for (const body of [a, b, c]) {
      const text = JSON.stringify(body);
      for (const secret of [invite.inviteCode, dana.inviteCode, old.inviteCode, 'permission', 'viewHealthInfo']) {
        assert.ok(!text.includes(secret), `connections must not contain "${secret}"`);
      }
      assertNoMedicalData(body);
    }

    expect(await sup('GET', `/admin/users/${randomUUID()}/caregivers`), 404);
    expect(await sup('GET', '/admin/users/not-an-id/caregivers'), 404);
    expect(await call('GET', `/admin/users/${ayesha.user.id}/caregivers`, { at: app, bearer: ayesha.token }), 401);
  });

  await check('deleting: super administrators only, with the email typed to confirm', async () => {
    const forbidden = expect(await plain('DELETE', `/admin/users/${ayesha.user.id}`, { confirmEmail: 'ayesha@example.com' }), 403);
    assert.equal(forbidden.error.code, 'admin_forbidden');
    expect(await sup('DELETE', `/admin/users/${ayesha.user.id}`, { confirmEmail: 'someone-else@example.com' }), 400);
    expect(await sup('DELETE', `/admin/users/${ayesha.user.id}`, { confirmEmail: 'ayesha@example.com' }, false), 403);
    assert.equal(expect(await sup('GET', `/admin/users/${ayesha.user.id}`), 200).status, 'active', 'nothing deleted yet');
  });

  await check('soft delete: account closed, connections ended, nobody else affected, nothing erased', async () => {
    const r = expect(await sup('DELETE', `/admin/users/${ayesha.user.id}`, { confirmEmail: 'AYESHA@example.com' }), 200);
    assert.deepEqual([r.status, r.caregiverConnectionsEnded], ['deleted', 1]);
    assert.ok(r.deletedAt);

    // The account is gone for its owner…
    const login = expect(await call('POST', '/auth/login', { at: app, json: { email: 'ayesha@example.com', password: 'patient-pass-1' } }), 401);
    assert.equal(login.error.code, 'invalid_credentials');
    assert.equal((await patientCall(ayesha.token, 'GET', '/medicines')).status, 401);
    // …the caregiver no longer sees her, with the reason in the history…
    assert.deepEqual(await (await patientCall(bilal.token, 'GET', '/care/caring')).json(), []);
    const events = await db.query<{ description: string }>(`SELECT description FROM care_events WHERE link_id = $1 ORDER BY at DESC LIMIT 1`, [invite.id]);
    assert.match(events.rows[0]!.description, /closed by the Carevia team/);
    // …the caregiver's own account is untouched…
    assert.equal((await patientCall(bilal.token, 'GET', '/profile')).status, 200);
    assert.equal(expect(await sup('GET', `/admin/users/${bilal.user.id}`), 200).status, 'active');
    // …and nothing was erased (soft delete).
    const kept = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM medicines WHERE user_id = $1`, [ayesha.user.id]);
    assert.equal(kept.rows[0]!.n, 1);

    assert.equal(expect(await sup('GET', '/admin/users'), 200).total, 3, 'deleted accounts are hidden by default');
    assert.equal(expect(await sup('GET', '/admin/users?status=deleted'), 200).total, 1);
    expect(await sup('DELETE', `/admin/users/${ayesha.user.id}`, { confirmEmail: 'ayesha@example.com' }), 409);
    expect(await sup('PATCH', `/admin/users/${ayesha.user.id}`, { fullName: 'X Y', email: 'ayesha@example.com', phone: '' }), 409);
    expect(await sup('POST', `/admin/users/${ayesha.user.id}/reactivate`), 409);

    const dash = expect(await sup('GET', `/admin/dashboard?from=${today}&to=${today}&tz=Asia/Karachi`), 200);
    assert.deepEqual([dash.accounts.total, dash.caregivers.activeConnections, dash.caregivers.endedConnections], [3, 0, 1]);
    const del = await audit('user.delete');
    assert.deepEqual([del.length, del[0]!.result, del[0]!.details.caregiverConnectionsEnded], [1, 'success', 1]);
  });

  await check('after a delete, connections show how they ended', async () => {
    const a = expect(await sup('GET', `/admin/users/${ayesha.user.id}/caregivers`), 200);
    const bilalLink = a.caregivers.find((l: { id: string }) => l.id === invite.id);
    assert.deepEqual([bilalLink.status, bilalLink.history.at(-1).type], ['revoked', 'revoked']);
    assert.ok(bilalLink.endedAt);
    const b = expect(await sup('GET', `/admin/users/${bilal.user.id}/caregivers`), 200);
    assert.deepEqual([b.caringFor[0].status, b.caringFor[0].person.accountStatus], ['revoked', 'deleted']);
  });

  // ---------- Module 8: plans ----------
  console.log('\nPlans');

  await check('plans: Basic is free, Premium has no price until one is set, features are honest', async () => {
    const r = expect(await plain('GET', '/admin/plans'), 200);
    assert.deepEqual(r.plans.map((p: { code: string }) => p.code), ['basic', 'premium']);
    const [basic, premium] = r.plans;
    assert.deepEqual([basic.free, basic.priceMinor, basic.periodMonths, basic.accounts], [true, 0, null, 3]);
    assert.deepEqual([premium.free, premium.priceMinor, premium.periodMonths, premium.accounts], [false, null, null, 0]);
    assert.equal(premium.accountsUnavailableReason, null);
    const ocr = premium.features.find((f: { key: string }) => f.key === 'ocr');
    assert.equal(ocr.availability, 'in_app');
    assert.equal(premium.features.find((f: { key: string }) => f.key === 'calling').availability, 'in_app', 'the simulated call is built (labelled as a demo)');
    assert.equal(r.limitsEnforced, true, 'the server checks plans (AI reading needs Premium)');
    assert.equal(r.limitsNote, null);
    assert.equal(premium.updatedBy, null);
    expect(await call('GET', '/admin/plans', { at: app, bearer: bilal.token }), 401);
  });

  await check('plans: only super administrators change them, and every value is checked', async () => {
    const forbidden = expect(await plain('PATCH', '/admin/plans/premium', { priceMinor: 49_900, periodMonths: 1 }), 403);
    assert.equal(forbidden.error.code, 'admin_forbidden');
    expect(await sup('PATCH', '/admin/plans/premium', { priceMinor: 49_900, periodMonths: 1 }, false), 403);
    assert.equal(expect(await sup('PATCH', '/admin/plans/premium', { priceMinor: 49_900 }), 400).error.code, 'incomplete_price');
    for (const bad of [{}, { priceMinor: 0, periodMonths: 1 }, { priceMinor: 1.5, periodMonths: 1 }, { priceMinor: '499', periodMonths: 1 },
      { priceMinor: 100, periodMonths: 2 }, { priceMinor: 100, periodMonths: 1, currency: 'XYZ' }, { description: 'short' }]) {
      expect(await sup('PATCH', '/admin/plans/premium', bad), 400);
    }
    assert.equal(expect(await sup('PATCH', '/admin/plans/basic', { priceMinor: 100 }), 409).error.code, 'basic_is_free');
    expect(await sup('PATCH', '/admin/plans/gold', { description: 'A plan that does not exist.' }), 404);
    assert.equal(expect(await sup('GET', '/admin/plans'), 200).plans[1].priceMinor, null, 'nothing changed');
    assert.equal((await audit('plan.update')).length, 0);
  });

  await check('plans: a super administrator sets the Premium price; the change is audited', async () => {
    const p = expect(await sup('PATCH', '/admin/plans/premium', { priceMinor: 49_900, periodMonths: 1, currency: 'PKR' }), 200);
    assert.deepEqual([p.priceMinor, p.periodMonths, p.currency, p.updatedBy.email], [49_900, 1, 'PKR', 'admin@carevia.test']);
    // Changing one field keeps the others.
    const q = expect(await sup('PATCH', '/admin/plans/premium', { periodMonths: 12 }), 200);
    assert.deepEqual([q.priceMinor, q.periodMonths], [49_900, 12]);
    const basic = expect(await sup('PATCH', '/admin/plans/basic', { description: 'Free forever: medicines, reminders and history.' }), 200);
    assert.equal(basic.description, 'Free forever: medicines, reminders and history.');
    // Saving the same values again records nothing.
    expect(await sup('PATCH', '/admin/plans/premium', { periodMonths: 12 }), 200);

    const log = await audit('plan.update');
    assert.equal(log.length, 3);
    assert.deepEqual(log[0]!.details, { priceMinorFrom: null, priceMinorTo: 49_900, periodMonthsFrom: null, periodMonthsTo: 1 });
    assert.deepEqual(log[1]!.details, { periodMonthsFrom: 1, periodMonthsTo: 12 });
    assert.deepEqual(log[2]!.details, { descriptionChanged: 1 });
    // The dashboard still reports no revenue: a price is not a sale.
    const dash = expect(await sup('GET', `/admin/dashboard?from=${today}&to=${today}&tz=Asia/Karachi`), 200);
    assert.equal(dash.sales.verifiedRevenue, 0);
  });

  // ---------- Module 9: subscriptions · Module 10: sales ----------
  console.log('\nSubscriptions, payments and sales');
  const DAY = 86_400_000;
  const pay = (reference: string, amountMinor = 49_900, method = 'jazzcash') => ({ amountMinor, currency: 'PKR', method, reference, paidOn: today });
  const sub = (userId: string) => sup('GET', `/admin/subscriptions/${userId}`);

  await check('a verified payment starts Premium; more days are added on top while it runs', async () => {
    const first = expect(await plain('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { days: 30, payment: pay('JC-1001') }), 200);
    assert.deepEqual([first.result, first.subscription.status, first.subscription.daysLeft], ['activated', 'active', 30]);
    const end1 = Date.parse(first.subscription.currentPeriodEnd);
    assert.ok(Math.abs(end1 - (Date.now() + 30 * DAY)) < 60_000, 'starts now, ends in 30 days');

    const second = expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { days: 30, payment: pay('JC-1002') }), 200);
    assert.equal(second.result, 'extended');
    assert.equal(Date.parse(second.subscription.currentPeriodEnd) - end1, 30 * DAY, '30 more days on top of the end date');
    assert.equal(second.subscription.startedAt, first.subscription.startedAt);
    assert.deepEqual(second.history.map((h: { action: string; days: number }) => [h.action, h.days]), [['extended', 30], ['activated', 30]]);
    assert.deepEqual(second.payments.map((p: { reference: string; kind: string; verifiedBy: string }) => [p.reference, p.kind]), [['JC-1002', 'renewal'], ['JC-1001', 'new']]);

    const u = expect(await sup('GET', `/admin/users/${bilal.user.id}`), 200);
    assert.deepEqual([u.plan, u.subscriptionStatus], ['premium', 'active']);
    assert.deepEqual(expect(await sup('GET', '/admin/users?plan=premium'), 200).items.map((i: { id: string }) => i.id), [bilal.user.id]);
    const plans = expect(await sup('GET', '/admin/plans'), 200);
    assert.equal(plans.plans[1].accounts, 1);
    assert.equal((await audit('subscription.activate')).length, 1);
    assert.deepEqual((await audit('subscription.extend'))[0]!.details.days, 30);
  });

  await check('plans: name and benefits are editable; running subscriptions and payments are untouched', async () => {
    const before = expect(await sub(bilal.user.id), 200);
    const r = expect(await sup('PATCH', '/admin/plans/premium', { name: 'Premium Plus', benefits: ['  AI prescription reading  ', 'Priority support'], priceMinor: 59_900 }), 200);
    assert.deepEqual([r.name, r.benefits, r.priceMinor, r.periodMonths], ['Premium Plus', ['AI prescription reading', 'Priority support'], 59_900, 12]);
    const after = expect(await sub(bilal.user.id), 200);
    assert.deepEqual([after.subscription, after.payments, after.history], [before.subscription, before.payments, before.history], 'a new price never changes a running subscription');

    const log = (await audit('plan.update')).find((e) => e.details.nameTo === 'Premium Plus')!;
    assert.deepEqual(log.details, { priceMinorFrom: 49_900, priceMinorTo: 59_900, nameFrom: 'Premium', nameTo: 'Premium Plus', benefitsBefore: 0, benefitsAfter: 2 });

    // Basic: name, description and benefits, never a price.
    assert.deepEqual(expect(await sup('PATCH', '/admin/plans/basic', { benefits: ['Free forever'] }), 200).benefits, ['Free forever']);
    assert.equal(expect(await sup('PATCH', '/admin/plans/basic', { priceMinor: 100, periodMonths: 1 }), 409).error.code, 'basic_is_free');

    // Checked on the server, whatever the form sends.
    for (const bad of [
      { benefits: ['Same benefit', 'SAME BENEFIT'] },
      { benefits: ['no'] },
      { benefits: Array.from({ length: 13 }, (_, i) => `Benefit number ${i}`) },
      { benefits: 'not a list' },
      { name: 'X' },
      { name: 'a'.repeat(41) },
    ]) {
      expect(await sup('PATCH', '/admin/plans/premium', bad), 400);
    }
    assert.equal(expect(await sup('PATCH', '/admin/plans/premium', { name: 'basic' }), 409).error.code, 'duplicate_plan_name');
    expect(await plain('PATCH', '/admin/plans/premium', { benefits: [] }), 403);
    const unchanged = expect(await plain('GET', '/admin/plans'), 200).plans[1];
    assert.deepEqual([unchanged.name, unchanged.benefits], ['Premium Plus', ['AI prescription reading', 'Priority support']]);

    // Back to the values the later checks expect.
    expect(await sup('PATCH', '/admin/plans/premium', { name: 'Premium', benefits: [], priceMinor: 49_900 }), 200);
    expect(await sup('PATCH', '/admin/plans/basic', { benefits: [] }), 200);
  });

  await check('plans before db/06: everything works, and saving benefits explains the update', async () => {
    await db.query(`ALTER TABLE plans DROP CONSTRAINT plans_benefits_list`);
    await db.query(`ALTER TABLE plans DROP COLUMN benefits`);
    const r = expect(await sup('GET', '/admin/plans'), 200);
    assert.deepEqual(r.plans.map((p: { benefits: unknown }) => p.benefits), [null, null]);
    assert.equal(expect(await sup('PATCH', '/admin/plans/premium', { benefits: ['Priority support'] }), 503).error.code, 'database_update_needed');
    expect(await sup('PATCH', '/admin/plans/premium', { name: 'Premium' }), 200);
    const sys = expect(await sup('GET', '/admin/system'), 200);
    assert.deepEqual([sys.database.upToDate, sys.database.schema.find((x: { file: string }) => x.file === '06-plan-benefits.sql').applied], [false, false]);
    // The update file can be run (again) at any time.
    const sql = await readFile(new URL('../db/06-plan-benefits.sql', import.meta.url), 'utf8');
    await pg.exec(sql);
    await pg.exec(sql);
    assert.deepEqual(expect(await sup('GET', '/admin/plans'), 200).plans.map((p: { benefits: unknown }) => p.benefits), [[], []]);
    assert.equal(expect(await sup('GET', '/admin/system'), 200).database.upToDate, true);
  });

  await check('the same receipt can’t be recorded twice, and bad requests change nothing', async () => {
    const before = expect(await sub(bilal.user.id), 200);
    assert.equal(expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { days: 30, payment: pay('jc-1001') }), 409).error.code, 'duplicate_payment');
    const future = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
    for (const bad of [
      { days: 0, payment: pay('X1') },
      { days: 731, payment: pay('X2') },
      { days: 1.5, payment: pay('X3') },
      { days: 30, payment: { ...pay('X4'), amountMinor: 0 } },
      { days: 30, payment: { ...pay('X5'), paidOn: future } },
      { days: 30, payment: null },
      { days: 30, payment: null, note: 'hm' },
      { days: 30 },
    ]) {
      expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/extend`, bad), 400);
    }
    assert.equal(expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { days: 30, payment: { ...pay('X6'), currency: 'USD' } }), 400).error.code, 'wrong_currency');
    expect(await sup('POST', `/admin/subscriptions/${ayesha.user.id}/extend`, { days: 30, payment: pay('X7') }), 409);
    expect(await sup('POST', `/admin/subscriptions/${randomUUID()}/extend`, { days: 30, payment: pay('X8') }), 404);
    expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { days: 30, payment: pay('X9') }, false), 403);
    expect(await call('POST', `/admin/subscriptions/${bilal.user.id}/extend`, { at: app, bearer: bilal.token, json: { days: 30, payment: pay('X10') } }), 401);
    const after = expect(await sub(bilal.user.id), 200);
    assert.deepEqual([after.subscription.currentPeriodEnd, after.payments.length], [before.subscription.currentPeriodEnd, 2]);
  });

  await check('complimentary days need a reason; after expiry, days count from today', async () => {
    const comp = expect(await sup('POST', `/admin/subscriptions/${chen.user.id}/extend`, { days: 7, payment: null, note: 'Pilot study participant' }), 200);
    assert.deepEqual([comp.result, comp.payments.length, comp.history[0].complimentary, comp.history[0].note], ['activated', 0, true, 'Pilot study participant']);

    // Let it lapse.
    await db.query(`UPDATE subscriptions SET current_period_end = now() - interval '10 days' WHERE user_id = $1`, [chen.user.id]);
    const lapsed = expect(await sub(chen.user.id), 200);
    assert.deepEqual([lapsed.subscription.status, lapsed.subscription.daysLeft], ['expired', 0]);
    assert.equal(expect(await sup('GET', `/admin/users/${chen.user.id}`), 200).plan, 'basic');
    assert.equal(expect(await sup('GET', `/admin/dashboard?from=${today}&to=${today}&tz=Asia/Karachi`), 200).subscriptions.expiredPremium, 1);

    const again = expect(await sup('POST', `/admin/subscriptions/${chen.user.id}/extend`, { days: 30, payment: pay('EP-77', 59_900, 'easypaisa') }), 200);
    assert.equal(again.result, 'activated');
    assert.ok(Math.abs(Date.parse(again.subscription.currentPeriodEnd) - (Date.now() + 30 * DAY)) < 60_000, 'not added to the old end date');
  });

  await check('cancelling ends Premium now, with a reason', async () => {
    expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/cancel`, {}), 400);
    const c = expect(await plain('POST', `/admin/subscriptions/${bilal.user.id}/cancel`, { reason: 'Refund requested by the user' }), 200);
    assert.deepEqual([c.subscription.status, c.history[0].action, c.history[0].note], ['cancelled', 'cancelled', 'Refund requested by the user']);
    assert.ok(Date.parse(c.subscription.currentPeriodEnd) <= Date.now());
    assert.equal(expect(await sup('GET', `/admin/users/${bilal.user.id}`), 200).plan, 'basic');
    expect(await sup('POST', `/admin/subscriptions/${bilal.user.id}/cancel`, { reason: 'Again, by mistake' }), 409);
    assert.equal(c.payments.length, 2, 'payments stay on record');
  });

  await check('payments: listed and searchable; voiding is super-admin only and keeps the record', async () => {
    const all = expect(await plain('GET', '/admin/payments'), 200);
    assert.equal(all.total, 3);
    assert.deepEqual(all.items[0].user.id !== undefined, true);
    const found = expect(await plain('GET', '/admin/payments?search=JC-1002'), 200);
    assert.deepEqual([found.total, found.items[0].user.fullName, found.items[0].kind, found.items[0].days], [1, 'Bilal Ahmed', 'renewal', 30]);
    assert.equal(expect(await plain('GET', '/admin/payments?method=easypaisa'), 200).total, 1);
    const id = found.items[0].id;

    assert.equal(expect(await plain('POST', `/admin/payments/${id}/void`, { reason: 'Entered twice by mistake' }), 403).error.code, 'admin_forbidden');
    expect(await sup('POST', `/admin/payments/${id}/void`, {}), 400);
    const v = expect(await sup('POST', `/admin/payments/${id}/void`, { reason: 'Entered twice by mistake' }), 200);
    assert.deepEqual([v.status, v.voidReason, v.voidedBy], ['voided', 'Entered twice by mistake', 'admin@carevia.test']);
    expect(await sup('POST', `/admin/payments/${id}/void`, { reason: 'Entered twice by mistake' }), 409);
    expect(await sup('POST', `/admin/payments/${randomUUID()}/void`, { reason: 'No such payment here' }), 404);
    assert.equal(expect(await sup('GET', '/admin/payments?status=voided'), 200).total, 1);
    assert.equal((await audit('payment.void')).length, 1);
  });

  await check('audit log: super administrators read it, filtered and paged; nothing medical; plain admins refused', async () => {
    const range = `from=${daysAgo(1)}&to=${today}&tz=Asia/Karachi`;
    assert.equal(expect(await plain('GET', `/admin/audit-log?${range}`), 403).error.code, 'admin_forbidden');
    const all = expect(await sup('GET', `/admin/audit-log?${range}&pageSize=100`), 200);
    assert.ok(all.total > 0 && all.items.length === Math.min(all.total, 100));
    assert.equal(all.summary.total, all.total);
    assert.ok(all.items.every((e: any, i: number, a: any[]) => i === 0 || a[i - 1].at >= e.at), 'newest first');
    assertNoMedicalData(all.items.map((e: any) => ({ ...e, details: Object.keys(e.details) })));
    assert.ok(all.admins.some((a: any) => a.email === 'admin@carevia.test'));

    const voids = expect(await sup('GET', `/admin/audit-log?${range}&category=billing`), 200);
    assert.ok(voids.items.some((e: any) => e.action === 'payment.void' && e.target?.label));
    assert.ok(voids.items.every((e: any) => /^(subscription|payment|payment_request)\./.test(e.action)));
    const problems = expect(await sup('GET', `/admin/audit-log?${range}&result=problem`), 200);
    assert.ok(problems.items.every((e: any) => e.result !== 'success'));
    assert.equal(problems.total, all.summary.problems);
    const mine = expect(await sup('GET', `/admin/audit-log?${range}&admin=PLAIN@carevia.test`), 200);
    assert.ok(mine.total > 0 && mine.items.every((e: any) => e.admin.email === 'plain@carevia.test'));
    expect(await sup('GET', `/admin/audit-log?${range}&search=${encodeURIComponent("%' OR 1=1 --")}`), 200);
    expect(await sup('GET', `/admin/audit-log?from=${today}&to=${daysAgo(3)}`), 400);

    const one = expect(await sup('GET', `/admin/audit-log/${all.items[0].id}`), 200);
    assert.equal(one.id, all.items[0].id);
    expect(await sup('GET', '/admin/audit-log/99999999'), 404);
    expect(await sup('GET', '/admin/audit-log/not-a-number'), 404);
    assert.equal(expect(await sup('GET', `/admin/audit-log?${range}`), 200).total, all.total, 'reading the log adds nothing to it');
  });

  await check('money records can’t be changed or deleted, even directly in the database', async () => {
    await assert.rejects(db.query(`UPDATE subscription_payments SET amount_minor = 1`));
    await assert.rejects(db.query(`DELETE FROM subscription_payments`));
    await assert.rejects(db.query(`UPDATE subscription_payments SET void_reason = 'changed' WHERE status = 'voided'`));
    await assert.rejects(db.query(`UPDATE subscription_history SET days = 999`));
    await assert.rejects(db.query(`DELETE FROM subscription_history`));
    const n = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM subscription_payments WHERE amount_minor = 1`);
    assert.equal(n.rows[0]!.n, 0);
  });

  await check('sales: revenue counts verified payments only; new vs renewals; previous period', async () => {
    const r = expect(await sup('GET', `/admin/sales?from=${today}&to=${today}&tz=Asia/Karachi`), 200);
    // JC-1001 (499) + EP-77 (599); JC-1002 was voided.
    assert.deepEqual([r.currency, r.revenueMinor, r.payments, r.averageMinor], ['PKR', 109_800, 2, 54_900]);
    assert.deepEqual([r.previousRevenueMinor, r.previousPayments], [0, 0]);
    assert.deepEqual(r.voided, { payments: 1, amountMinor: 49_900 });
    assert.deepEqual([r.newSubscriptions, r.renewals, r.complimentary, r.cancellations], [3, 1, 1, 1]);
    assert.deepEqual(r.byMethod, [
      { method: 'easypaisa', payments: 1, amountMinor: 59_900 },
      { method: 'jazzcash', payments: 1, amountMinor: 49_900 },
    ]);
    assert.deepEqual(r.series.revenue, [{ bucket: today, amountMinor: 109_800, payments: 2 }]);
    assert.equal(r.series.newSubscriptions[0].count, 3);
    assert.deepEqual(r.otherCurrencies, []);
    assertNoMedicalData(r);

    const week = expect(await sup('GET', `/admin/sales?from=${daysAgo(6)}&to=${today}&tz=Asia/Karachi`), 200);
    assert.equal(week.series.revenue.length, 7);
    assert.equal(week.series.revenue.reduce((n: number, p: { amountMinor: number }) => n + p.amountMinor, 0), 109_800);
    expect(await sup('GET', `/admin/sales?from=${today}&to=${daysAgo(1)}`), 400);
    expect(await call('GET', `/admin/sales?from=${today}&to=${today}`, { at: app, bearer: chen.token }), 401);

    const d = expect(await sup('GET', `/admin/dashboard?from=${today}&to=${today}&tz=Asia/Karachi`), 200);
    assert.deepEqual([d.sales.verifiedRevenue, d.sales.subscriptionSales, d.subscriptions.activePremium, d.plans.premium], [109_800, 2, 1, 1]);
    assert.equal(d.series.revenue.at(-1).amountMinor, 109_800);
    assert.equal(d.series.premiumStarts.at(-1).count, 3);
  });

  await check('subscriptions list: status counts, filters and sorting', async () => {
    const l = expect(await plain('GET', '/admin/subscriptions'), 200);
    assert.deepEqual([l.total, l.counts, l.currency], [2, { active: 1, expired: 0, cancelled: 1 }, 'PKR']);
    const active = expect(await plain('GET', '/admin/subscriptions?status=active'), 200);
    assert.deepEqual([active.total, active.items[0].user.id, active.items[0].payments, active.items[0].paidTotalMinor], [1, chen.user.id, 1, 59_900]);
    const bilalRow = expect(await plain('GET', '/admin/subscriptions?search=bilal'), 200).items[0];
    assert.deepEqual([bilalRow.status, bilalRow.payments, bilalRow.paidTotalMinor], ['cancelled', 1, 49_900], 'voided payments are not counted as paid');
    expect(await plain('GET', '/admin/subscriptions?status=paid'), 400);
  });

  await check('deleting an account ends its Premium; its payments stay on record', async () => {
    const r = expect(await sup('DELETE', `/admin/users/${chen.user.id}`, { confirmEmail: 'chen@example.com' }), 200);
    assert.equal(r.status, 'deleted');
    const s2 = expect(await sub(chen.user.id), 200);
    assert.deepEqual([s2.subscription.status, s2.history[0].note, s2.payments.length], ['cancelled', 'The account was deleted.', 1]);
    assert.equal(expect(await sup('GET', `/admin/sales?from=${today}&to=${today}&tz=Asia/Karachi`), 200).revenueMinor, 109_800, 'revenue already received still counts');
  });

  // ---------- Module 11: caregiver overview · Module 12: reports ----------
  console.log('\nCaregivers and reports');
  const hina = await register('Hina Shah', 'hina@example.com');
  const imran = await register('Imran Ali', 'imran@example.com');
  const hinaInvite = (await (
    await patientCall(hina.token, 'POST', '/care/links', {
      caregiverName: 'Imran Ali',
      caregiverEmail: 'imran@example.com',
      relationship: 'Son',
      permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: true, viewHealthInfo: true },
    })
  ).json()) as { inviteCode: string };
  assert.equal((await patientCall(imran.token, 'POST', '/care/invites/accept', { code: hinaInvite.inviteCode })).status, 200);
  const todayRange = `from=${today}&to=${today}&tz=Asia/Karachi`;

  await check('caregiver overview: accounts, connections, statuses and trends', async () => {
    const o = expect(await plain('GET', `/admin/caregivers/overview?${todayRange}`), 200);
    assert.deepEqual(
      [o.caregivers, o.activeCaregivers, o.patientsWithCaregivers, o.activeConnections, o.averagePatientsPerCaregiver],
      [2, 1, 1, 1, 1],
      'Bilal (connection ended) and Imran (connected to Hina)',
    );
    assert.deepEqual([o.newCaregivers, o.previousNewCaregivers, o.newConnections, o.invitationsSent, o.endedConnections], [2, 0, 2, 5, 1]);
    assert.deepEqual(o.connectionStatus, { active: 1, pending: 0, declined: 0, expired: 0, cancelled: 3, revoked: 1, left: 0 });
    assert.equal(o.series.newConnections.at(-1).count, 2);
    assertNoMedicalData(o);
    expect(await call('GET', `/admin/caregivers/overview?${todayRange}`, { at: app, bearer: imran.token }), 401);
    expect(await plain('GET', `/admin/caregivers/overview?from=${today}`), 400);
  });

  await check('caregiver list: who looks after how many, searchable, no sharing settings', async () => {
    const l = expect(await plain('GET', '/admin/caregivers'), 200);
    assert.deepEqual(
      l.items.map((c: { fullName: string; activePatients: number; patientsEver: number }) => [c.fullName, c.activePatients, c.patientsEver]),
      [['Imran Ali', 1, 1], ['Bilal Ahmed', 0, 1]],
    );
    assert.equal(l.total, 2);
    assert.deepEqual(expect(await plain('GET', '/admin/caregivers?connection=active'), 200).items.map((c: { id: string }) => c.id), [imran.user.id]);
    assert.deepEqual(expect(await plain('GET', '/admin/caregivers?connection=ended'), 200).items.map((c: { id: string }) => c.id), [bilal.user.id]);
    assert.equal(expect(await plain('GET', '/admin/caregivers?search=BIL'), 200).total, 1);
    assert.equal(expect(await plain('GET', '/admin/caregivers?sort=name&dir=asc'), 200).items[0].fullName, 'Bilal Ahmed');
    expect(await plain('GET', '/admin/caregivers?sort=permissions'), 400);
    assert.ok(!JSON.stringify(l).includes('permission'));
    assertNoMedicalData(l);
  });

  await check('reports: users, subscriptions, sales, caregivers, platform, from the same numbers', async () => {
    const get = async (kind: string) => expect(await plain('GET', `/admin/reports/${kind}?${todayRange}`), 200);
    const pick = (r: { summary: { key: string; value: number }[] }) => Object.fromEntries(r.summary.map((x) => [x.key, x.value]));

    const users = await get('users');
    assert.deepEqual(
      [pick(users).total, pick(users).premium, pick(users).deactivations, pick(users).reactivations, pick(users).deletions],
      [4, 0, 1, 1, 2],
    );
    assert.equal(users.series.rows.length, 1);
    assert.equal(users.series.rows[0].deletions, 2);

    const subs = await get('subscriptions');
    assert.deepEqual([pick(subs).started, pick(subs).renewed, pick(subs).cancelled, pick(subs).complimentary, pick(subs).days], [3, 1, 2, 1, 97]);
    assert.deepEqual(subs.tables[0].rows, [{ length: '7 days', grants: 1, paid: 0 }, { length: '30 days', grants: 3, paid: 3 }]);

    const sales = await get('sales');
    assert.deepEqual([pick(sales).revenue, pick(sales).payments, pick(sales).voided, pick(sales).voidedAmount, sales.currency], [109_800, 2, 1, 49_900, 'PKR']);
    assert.deepEqual(sales.series.rows, [{ bucket: today, revenue: 109_800, payments: 2 }]);

    const care = await get('caregivers');
    assert.equal(pick(care).caregivers, 2);

    const platform = await get('platform');
    assert.deepEqual([pick(platform).accounts, pick(platform).revenue], [4, 109_800]);
    assert.deepEqual(Object.keys(platform.series.rows[0]), ['bucket', 'registrations', 'signIns', 'premiumStarts', 'connections', 'revenue']);

    for (const r of [users, subs, sales, care, platform]) assertNoMedicalData(r);
    expect(await plain('GET', `/admin/reports/medicines?${todayRange}`), 404);
    expect(await plain('GET', `/admin/reports/users?from=${today}&to=${daysAgo(3)}`), 400);
    expect(await call('GET', `/admin/reports/users?${todayRange}`, { at: app, bearer: hina.token }), 401);
  });

  await check('report CSV: a download, audited, with formulas neutralised', async () => {
    const res = await fetch(`${app}/admin/reports/sales/export?${todayRange}`, { headers: { cookie: plainCookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/csv/);
    assert.match(res.headers.get('content-disposition') ?? '', new RegExp(`attachment; filename="carevia-sales-report-${today}-to-${today}\\.csv"`));
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'starts with a UTF-8 BOM for Excel');
    const text = bytes.subarray(3).toString('utf8');
    assert.ok(text.startsWith('Sales report\r\n'), text.slice(0, 300));
    assert.ok(text.includes('Verified revenue (PKR),1098.00'));
    assert.ok(text.includes(`Period starting,Revenue (PKR),Payments\r\n${today},1098.00,2`));
    assert.ok(text.includes('JazzCash,1,499.00'));
    const log = await audit('report.export');
    assert.deepEqual([log.length, log[0]!.admin_email, log[0]!.details.from], [1, 'plain@carevia.test', today]);

    expect(await call('GET', `/admin/reports/sales/export?${todayRange}`, { at: app }), 401);
    assert.equal((await audit('report.export')).length, 1, 'refused downloads are not counted as exports');

    assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
    assert.equal(csvCell('+1'), `'+1`);
    assert.equal(csvCell('@SUM(A1)'), `'@SUM(A1)`);
    assert.equal(csvCell('-5'), `'-5`);
    assert.equal(csvCell(-5), '-5');
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell(null), '');
  });

  // ---------- Module 14: settings · Module 15: proxy ----------
  console.log('\nSettings and deployment');
  // A fresh server, so the password limiter starts empty.
  const setApp = await start();
  await createAdmin('settings@carevia.test', 'admin');
  const login = (password = PASSWORD) => call('POST', '/admin/auth/login', { at: setApp, json: { email: 'settings@carevia.test', password } });
  const mine = cookieFrom(await login());
  const other = cookieFrom(await login());
  const me = (cookie: string) => (method: string, url: string, json?: unknown, csrf = true) => call(method, url, { at: setApp, cookie, json, csrf });
  const acct = me(mine);

  await check('profile: an admin renames themselves; audited; nothing else changes', async () => {
    const r = expect(await acct('PATCH', '/admin/account/profile', { fullName: '  Sana Settings  ' }), 200);
    assert.deepEqual(r.admin, { id: r.admin.id, email: 'settings@carevia.test', fullName: 'Sana Settings', role: 'admin' });
    assert.equal(expect(await acct('GET', '/admin/auth/me'), 200).admin.fullName, 'Sana Settings');
    const log = await audit('admin.profile_update');
    assert.deepEqual([log.length, log[0]!.details.from, log[0]!.details.to], [1, 'Test Admin', 'Sana Settings']);
    expect(await acct('PATCH', '/admin/account/profile', { fullName: 'S' }), 400);
    expect(await acct('PATCH', '/admin/account/profile', { fullName: 'Sana', role: 'super_admin', email: 'x@y.z' }), 200);
    const row = (await db.query<{ role: string; email: string }>(`SELECT role, email FROM admin_users WHERE email = 'settings@carevia.test'`)).rows[0]!;
    assert.deepEqual([row.role, row.email], ['admin', 'settings@carevia.test'], 'role and email are not editable here');
    expect(await acct('PATCH', '/admin/account/profile', { fullName: 'Sana' }, false), 403);
    expect(await call('PATCH', '/admin/account/profile', { at: setApp, json: { fullName: 'Nobody' } }), 401);
  });

  await check('sessions: lists where you are signed in, never the token', async () => {
    const r = expect(await acct('GET', '/admin/account/sessions'), 200);
    assert.equal(r.sessions.length, 2);
    assert.deepEqual(r.sessions.map((x: { current: boolean }) => x.current), [true, false], 'this session first');
    assert.ok(r.passwordChangedAt);
    const tokens = [mine, other].map((c) => c.split('=')[1]!);
    for (const t of tokens) assert.ok(!JSON.stringify(r).includes(t), 'no session token in the response');
    assert.ok(!JSON.stringify(r).includes('token_hash'));
  });

  await check('password: wrong current password is refused without signing out, and audited', async () => {
    const r = expect(await acct('POST', '/admin/account/password', { currentPassword: 'not it', newPassword: 'a brand new passphrase' }), 400);
    assert.equal(r.error.code, 'wrong_password');
    expect(await acct('GET', '/admin/auth/me'), 200);
    assert.equal((await audit('admin.password_change')).at(-1)!.result, 'failure');
    assert.equal(expect(await acct('POST', '/admin/account/password', { currentPassword: PASSWORD, newPassword: 'short' }), 400).error.code, 'invalid_request');
    assert.equal(expect(await acct('POST', '/admin/account/password', { currentPassword: PASSWORD, newPassword: PASSWORD }), 400).error.code, 'same_password');
    assert.equal(expect(await acct('POST', '/admin/account/password', { currentPassword: PASSWORD, newPassword: 'SETTINGS@carevia.test' }), 400).error.code, 'weak_password');
  });

  const NEW_PASSWORD = 'a brand new passphrase';
  await check('password: changing it signs out other sessions; the old password stops working', async () => {
    const r = expect(await acct('POST', '/admin/account/password', { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }), 200);
    assert.equal(r.otherSessionsEnded, 1);
    expect(await acct('GET', '/admin/auth/me'), 200);
    expect(await me(other)('GET', '/admin/auth/me'), 401);
    expect(await login(), 401);
    const fresh = await login(NEW_PASSWORD);
    assert.equal(fresh.status, 200);
    const log = (await audit('admin.password_change')).at(-1)!;
    assert.deepEqual([log.result, log.details.otherSessionsEnded], ['success', 1]);
    const all = JSON.stringify((await db.query(`SELECT details FROM admin_audit_log`)).rows);
    assert.ok(!all.includes(NEW_PASSWORD) && !all.includes(PASSWORD), 'passwords never reach the audit log');

    // And "sign out everywhere else" on its own:
    const third = cookieFrom(fresh);
    const out = expect(await acct('POST', '/admin/account/sessions/revoke-others'), 200);
    assert.equal(out.sessionsEnded, 1);
    expect(await me(third)('GET', '/admin/auth/me'), 401);
    expect(await acct('GET', '/admin/auth/me'), 200);
    assert.equal((await audit('admin.sessions_revoke')).at(-1)!.details.sessionsEnded, 1);
    expect(await acct('POST', '/admin/account/sessions/revoke-others', undefined, false), 403);
  });

  await check('system information: set-up facts for any admin, and no secrets', async () => {
    const r = expect(await acct('GET', '/admin/system'), 200);
    assert.equal(r.database.connected, true);
    assert.equal(r.database.upToDate, true);
    assert.deepEqual(r.database.schema.map((x: { file: string }) => x.file), ['01-schema.sql', '02-admin.sql', '03-account-status.sql', '04-plans.sql', '05-subscriptions.sql', '06-plan-benefits.sql', '07-payment-requests.sql', '08-email.sql', '09-email-verification.sql', '10-caregiver-accounts.sql', '11-leave-requests-and-admin-reset.sql', '12-account-change-undo.sql', '13-plan-offers-and-free-mode.sql', '14-account-deletion-grace.sql']);
    assert.equal(r.server.version, '1.0.0');
    assert.deepEqual([r.security.sessionHours, r.security.idleMinutes, r.security.secureCookie, r.security.minPasswordLength], [8, 30, false, 12]);
    assert.deepEqual(r.features, { prescriptionReading: false, prescriptionReadingProvider: null, planLimitsEnforced: true, paymentGateway: false });
    assert.equal(r.administrators.active, 3);
    const text = JSON.stringify(r);
    for (const secret of [baseConfig.JWT_SECRET, baseConfig.UPLOAD_DIR, 'pglite', 'password', 'DATABASE_URL']) {
      assert.ok(!text.includes(secret), `system information must not contain ${secret}`);
    }
    expect(await call('GET', '/admin/system', { at: setApp }), 401);
  });

  await check('TRUST_PROXY: off by default, refuses "true", accepts proxies by name or count', async () => {
    const env = { DATABASE_URL: 'x', JWT_SECRET: baseConfig.JWT_SECRET };
    assert.equal(loadConfig(env).TRUST_PROXY, false);
    assert.equal(loadConfig({ ...env, TRUST_PROXY: 'false' }).TRUST_PROXY, false);
    assert.equal(loadConfig({ ...env, TRUST_PROXY: '1' }).TRUST_PROXY, 1);
    assert.equal(loadConfig({ ...env, TRUST_PROXY: 'loopback' }).TRUST_PROXY, 'loopback');
    assert.equal(loadConfig({ ...env, TRUST_PROXY: '10.0.0.5, 10.0.0.0/8' }).TRUST_PROXY, '10.0.0.5, 10.0.0.0/8');
    assert.throws(() => loadConfig({ ...env, TRUST_PROXY: 'true' }), /fake their address/);
    assert.throws(() => loadConfig({ ...env, TRUST_PROXY: '0' }), /between 1 and 10/);
    assert.throws(() => loadConfig({ ...env, TRUST_PROXY: 'loopback; rm -rf' }), /TRUST_PROXY/);
  });

  await check('behind a trusted proxy the audit log records the real client address; otherwise a forged one is ignored', async () => {
    const ipOf = async () => (await db.query<{ ip: string }>(`SELECT ip FROM admin_audit_log WHERE action = 'admin.login' ORDER BY id DESC LIMIT 1`)).rows[0]!.ip;
    const forged = { 'x-forwarded-for': '203.0.113.9', 'x-carevia-admin': '1', 'content-type': 'application/json' };
    const body = JSON.stringify({ email: 'settings@carevia.test', password: 'wrong' });
    await fetch(`${setApp}/admin/auth/login`, { method: 'POST', headers: forged, body });
    assert.notEqual(await ipOf(), '203.0.113.9', 'no proxy configured: X-Forwarded-For is not believed');
    const proxied = await start({ ...baseConfig, TRUST_PROXY: 'loopback' });
    await fetch(`${proxied}/admin/auth/login`, { method: 'POST', headers: forged, body });
    assert.equal(await ipOf(), '203.0.113.9');
  });

  await check('payment requests from the app: the patient sends a receipt; an admin approves or rejects it', async () => {
    const zara = await register('Zara Malik', 'zara@example.com');
    const asZara = (method: string, url: string) => call(method, url, { at: app, bearer: zara.token, csrf: false });
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const send = async (fields: Record<string, string>, bytes: Buffer | null = PNG) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      if (bytes) form.append('photo', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'receipt.png');
      const res = await fetch(`${app}/plan/payment-requests`, { method: 'POST', headers: { authorization: `Bearer ${zara.token}` }, body: form });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { status: res.status, body: (await res.json()) as any };
    };

    // Where to pay: shown from the server, so it can change without a new app.
    const info = expect(await asZara('GET', '/plan/payment'), 200);
    assert.deepEqual(info.accounts.map((a: { method: string; accountNumber: string }) => [a.method, a.accountNumber]), [
      ['bank_transfer', '98110107090428'],
      ['easypaisa', '+923177953504'],
    ]);
    assert.ok(info.accounts.every((a: { accountTitle: string }) => a.accountTitle === 'Muhammad Ihtisham Sajjad'));
    assert.equal(info.latestRequest, null);

    // Bad requests: no screenshot, not an image, an empty or odd transaction ID, an unknown method.
    assert.equal((await send({ method: 'easypaisa', transactionId: 'EP-55501' }, null)).status, 400);
    assert.equal((await send({ method: 'easypaisa', transactionId: 'EP-55501' }, Buffer.from('not an image'))).status, 400);
    assert.equal((await send({ method: 'easypaisa', transactionId: 'x' })).status, 400);
    assert.equal((await send({ method: 'easypaisa', transactionId: '<script>' })).status, 400);
    assert.equal((await send({ method: 'card', transactionId: 'EP-55501' })).status, 400);

    // Sending never changes the plan by itself.
    const sent = await send({ method: 'easypaisa', transactionId: 'EP-55501' });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.deepEqual([sent.body.status, sent.body.transactionId, sent.body.reason], ['pending', 'EP-55501', null]);
    assert.equal(expect(await asZara('GET', '/plan'), 200).plan.code, 'basic');
    assert.equal((await send({ method: 'easypaisa', transactionId: 'EP-55502' })).body.error.code, 'request_pending', 'one waiting request at a time');

    // The admin sees it with the patient's name, and can open the screenshot. A patient token can't.
    const list = expect(await plain('GET', '/admin/payment-requests'), 200);
    const mine = list.requests.find((r: { id: string }) => r.id === sent.body.id);
    assert.deepEqual([mine.user.fullName, mine.method, mine.transactionId, mine.status], ['Zara Malik', 'easypaisa', 'EP-55501', 'pending']);
    assert.ok(list.pendingCount >= 1);
    assert.equal(list.premium.currency, 'PKR');
    const shot = await fetch(`${app}/admin/payment-requests/${sent.body.id}/screenshot`, { headers: { cookie: plainCookie, 'x-carevia-admin': '1' } });
    assert.deepEqual([shot.status, shot.headers.get('content-type'), shot.headers.get('cache-control')], [200, 'image/png', 'private, no-store']);
    assert.equal((await asZara('GET', `/admin/payment-requests/${sent.body.id}/screenshot`)).status, 401);

    // Approve: a verified payment is recorded with the transaction ID, and Premium starts.
    assert.equal(expect(await plain('POST', `/admin/payment-requests/${sent.body.id}/approve`, { days: 0, amountMinor: 49_900, paidOn: today }), 400).error.code, 'invalid_request');
    const approved = expect(await plain('POST', `/admin/payment-requests/${sent.body.id}/approve`, { days: 30, amountMinor: 49_900, paidOn: today }), 200);
    assert.equal(approved.request.status, 'approved');
    assert.equal(approved.subscription.subscription.status, 'active');
    assert.deepEqual(
      approved.subscription.payments.map((p: { method: string; reference: string; amountMinor: number }) => [p.method, p.reference, p.amountMinor]),
      [['easypaisa', 'EP-55501', 49_900]],
    );
    assert.equal(expect(await asZara('GET', '/plan'), 200).plan.code, 'premium');
    assert.equal(expect(await asZara('GET', '/plan/payment'), 200).latestRequest.status, 'approved');
    assert.equal(expect(await plain('POST', `/admin/payment-requests/${sent.body.id}/approve`, { days: 30, amountMinor: 49_900, paidOn: today }), 409).error.code, 'already_reviewed');
    assert.equal((await audit('payment_request.approve')).length, 1);

    // The same transaction can't be sent again; a rejected one gives the patient the reason.
    assert.equal((await send({ method: 'easypaisa', transactionId: 'ep-55501' })).body.error.code, 'duplicate_transaction');
    const second = await send({ method: 'bank_transfer', transactionId: 'MZ 7781/22' });
    assert.equal(second.status, 201);
    assert.equal(expect(await sup('POST', `/admin/payment-requests/${second.body.id}/reject`, { reason: 'no' }), 400).error.code, 'invalid_request');
    expect(await sup('POST', `/admin/payment-requests/${second.body.id}/reject`, { reason: 'No payment with this ID reached the Meezan account.' }), 200);
    const latest = expect(await asZara('GET', '/plan/payment'), 200).latestRequest;
    assert.deepEqual([latest.status, latest.reason], ['rejected', 'No payment with this ID reached the Meezan account.']);
    assert.equal(expect(await plain('GET', '/admin/payment-requests?status=rejected'), 200).requests.length, 1);
    // A rejected transaction ID can be sent again (e.g. after a typo was fixed).
    assert.equal((await send({ method: 'bank_transfer', transactionId: 'MZ 7781/22' })).status, 201);
  });

  await check('plans: super admins add, edit, hide and delete Premium offers; turning plans off makes everything free', async () => {
    const omar = await register('Omar Farooq', 'omar@example.com');
    const asOmar = (method: string, url: string) => call(method, url, { at: app, bearer: omar.token, csrf: false });
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const send = async (fields: Record<string, string>) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      form.append('photo', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'receipt.png');
      const res = await fetch(`${app}/plan/payment-requests`, { method: 'POST', headers: { authorization: `Bearer ${omar.token}` }, body: form });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { status: res.status, body: (await res.json()) as any };
    };
    const yearly = { name: 'Premium Yearly', description: 'A whole year of every Premium feature.', priceMinor: 499_900, currency: 'PKR', periodMonths: 12 };

    expect(await plain('POST', '/admin/plans', yearly), 403);
    const made = expect(await sup('POST', '/admin/plans', yearly), 201);
    assert.deepEqual([made.code, made.tier, made.active, made.deletable], ['premium-yearly', 'premium', true, true]);
    assert.equal(expect(await sup('POST', '/admin/plans', yearly), 409).error.code, 'duplicate_plan_name');
    expect(await sup('POST', '/admin/plans', { ...yearly, name: 'No price' , priceMinor: undefined }), 400);
    assert.equal((await audit('plan.create')).length, 1);

    // The app lists it next to Premium, and a patient can pay for it.
    const listed = expect(await asOmar('GET', '/plan'), 200).plans;
    const offer = listed.find((p: { code: string }) => p.code === 'premium-yearly');
    assert.deepEqual([offer.tier, offer.price], ['premium', { amountMinor: 499_900, currency: 'PKR', periodMonths: 12 }]);
    assert.equal((await send({ method: 'easypaisa', transactionId: 'EP-90001', planCode: 'no-such-plan' })).body.error.code, 'plan_not_found');
    const sent = await send({ method: 'easypaisa', transactionId: 'EP-90001', planCode: 'premium-yearly' });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const request = expect(await plain('GET', '/admin/payment-requests'), 200).requests.find((r: { id: string }) => r.id === sent.body.id);
    assert.deepEqual([request.plan.code, request.plan.name, request.plan.priceMinor, request.plan.periodDays], ['premium-yearly', 'Premium Yearly', 499_900, 360]);

    // Someone asked to pay for it: it can be hidden, not deleted.
    assert.equal(expect(await sup('DELETE', '/admin/plans/premium-yearly'), 409).error.code, 'plan_in_use');
    assert.equal(expect(await sup('PATCH', '/admin/plans/premium-yearly', { active: false }), 200).active, false);
    assert.ok(!expect(await asOmar('GET', '/plan'), 200).plans.some((p: { code: string }) => p.code === 'premium-yearly'), 'hidden offers are not shown');
    expect(await sup('PATCH', '/admin/plans/premium-yearly', { active: true }), 200);

    // An unused offer can be deleted; Basic and the main Premium plan can't.
    const trial = expect(await sup('POST', '/admin/plans', { ...yearly, name: 'Premium Trial', priceMinor: 9_900, periodMonths: 1 }), 201);
    expect(await plain('DELETE', `/admin/plans/${trial.code}`), 403);
    expect(await sup('DELETE', `/admin/plans/${trial.code}`), 204);
    expect(await sup('DELETE', `/admin/plans/${trial.code}`), 404);
    assert.equal(expect(await sup('DELETE', '/admin/plans/premium'), 409).error.code, 'main_plan');
    expect(await sup('DELETE', '/admin/plans/basic'), 409);
    expect(await sup('PATCH', '/admin/plans/basic', { active: false }), 409);
    assert.equal((await audit('plan.delete')).length, 1);

    // Plans off: everyone gets every feature free, and nothing can be paid for.
    assert.equal(expect(await sup('GET', '/admin/plans'), 200).plansEnabled, true);
    expect(await plain('PUT', '/admin/plans/settings', { plansEnabled: false }), 403);
    assert.equal(expect(await sup('PUT', '/admin/plans/settings', { plansEnabled: false }), 200).plansEnabled, false);
    const free = expect(await asOmar('GET', '/plan'), 200).plan;
    assert.deepEqual([free.plansEnabled, free.features], [false, { prescriptionReading: true, callReminders: true }]);
    await db.query(`UPDATE payment_requests SET status = 'rejected', reviewed_at = now(), review_note = 'test cleanup' WHERE id = $1`, [sent.body.id]);
    assert.equal((await send({ method: 'easypaisa', transactionId: 'EP-90002' })).body.error.code, 'plans_off');
    assert.equal((await audit('plan.plans_off')).length, 1);
    expect(await sup('PUT', '/admin/plans/settings', { plansEnabled: true }), 200);
    const back = expect(await asOmar('GET', '/plan'), 200).plan;
    assert.deepEqual([back.plansEnabled, back.features.prescriptionReading], [true, false]);
  });

  await check('with email set up, admin sign-in needs the password and then a code emailed to the admin', async () => {
    const sent: OutgoingEmail[] = [];
    const mailer: Mailer = { configured: true, async send(e) { sent.push(e); return { messageId: null }; } };
    const otpBase = await start(baseConfig, mailer);
    expect(await call('POST', '/admin/auth/login', { at: otpBase, json: { email: 'admin@carevia.test', password: 'nope' } }), 401);
    assert.equal(sent.length, 0, 'no code without the right password');
    const step1 = await call('POST', '/admin/auth/login', { at: otpBase, json: { email: 'admin@carevia.test', password: PASSWORD } });
    const first = expect(step1, 200);
    assert.equal(first.codeRequired, true);
    assert.equal(first.admin, undefined);
    assert.ok(!step1.setCookie.some((c) => c.startsWith('carevia_admin=')), 'no session before the code');
    assert.equal(sent.at(-1)!.to, 'admin@carevia.test');
    const code = /Your sign-in code: (\d{6})/.exec(sent.at(-1)!.text)![1]!;
    const stored = await db.query<{ code_hash: string }>(`SELECT code_hash FROM admin_login_codes`);
    assert.ok(stored.rows.every((r) => !r.code_hash.includes(code)), 'only a hash is stored');
    const verify = (challengeId: string, c: string) => call('POST', '/admin/auth/login/verify', { at: otpBase, json: { challengeId, code: c } });
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal(expect(await verify(first.challengeId, wrong), 400).error.code, 'invalid_login_code');
    assert.equal((await audit('admin.login')).at(-1)?.result, 'failure');
    const cookie = cookieFrom(await verify(first.challengeId, code));
    expect(await call('GET', '/admin/auth/me', { at: otpBase, cookie }), 200);
    expect(await verify(first.challengeId, code), 400);
    assert.equal((await audit('admin.login')).at(-1)?.result, 'success');
  });

  await check('forgot password: a code by email sets a new password and ends every session; unknown emails get the same answer', async () => {
    const sent: OutgoingEmail[] = [];
    const mailer: Mailer = { configured: true, async send(e) { sent.push(e); return { messageId: null }; } };
    const at = await start(baseConfig, mailer);
    const settle = () => new Promise((r) => setTimeout(r, 30));
    const oldCookie = cookieFrom(await call('POST', '/admin/auth/login', { at: app, json: { email: 'plain@carevia.test', password: PASSWORD } }));

    assert.deepEqual(expect(await call('POST', '/admin/auth/password-reset', { at, json: { email: 'nobody@carevia.test' } }), 202).ok, true);
    await settle();
    assert.equal(sent.length, 0, 'no email for an unknown address, same answer');
    expect(await call('POST', '/admin/auth/password-reset', { at, json: { email: 'PLAIN@carevia.test' } }), 202);
    await settle();
    assert.equal(sent.at(-1)!.to, 'plain@carevia.test');
    const code = /Your reset code: (\d{6})/.exec(sent.at(-1)!.text)![1]!;
    const confirm = (c: string, newPassword = 'a-brand-new-password-1') =>
      call('POST', '/admin/auth/password-reset/confirm', { at, json: { email: 'plain@carevia.test', code: c, newPassword } });
    assert.equal(expect(await confirm(code === '000000' ? '111111' : '000000'), 400).error.code, 'invalid_reset_code');
    expect(await confirm(code, 'short'), 400);
    expect(await confirm(code), 200);
    expect(await confirm(code), 400);
    expect(await call('GET', '/admin/auth/me', { at: app, cookie: oldCookie }), 401);
    expect(await call('POST', '/admin/auth/login', { at, json: { email: 'plain@carevia.test', password: PASSWORD } }), 401);
    const actions = (await audit('admin.password_reset')).map((r: any) => r.result);
    assert.deepEqual([actions.includes('failure'), actions.includes('success')], [true, true]);

    // The owner is emailed a "This wasn't me" link; it undoes the change and ends every session.
    await settle();
    const changed = sent.at(-1)!;
    assert.equal(changed.subject, 'Your Carevia password was changed');
    const token = /\/account\/secure\/([\w-]+)/.exec(changed.text)![1]!;
    const pageAt = `${at}/account/secure/${token}`;
    const post = (p: string, r = p) =>
      fetch(pageAt, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ newPassword: p, repeat: r }) });
    assert.equal((await post('only-eleven')).status, 400, 'admins need at least 12 characters');
    assert.equal((await post('the-owners-own-password')).status, 200);
    assert.equal((await post('the-owners-own-password')).status, 410, 'works once');
    expect(await call('POST', '/admin/auth/login', { at, json: { email: 'plain@carevia.test', password: 'a-brand-new-password-1' } }), 401);
    assert.equal((await audit('admin.password_change_undone')).length, 1);

    const noEmail = await start(baseConfig);
    expect(await call('POST', '/admin/auth/password-reset', { at: noEmail, json: { email: 'plain@carevia.test' } }), 501);
  });

  await check('admin sign-in is rate-limited', async () => {
    const limitedBase = await start();
    for (let i = 0; i < 10; i++) {
      expect(await call('POST', '/admin/auth/login', { at: limitedBase, json: { email: 'admin@carevia.test', password: 'wrong' } }), 401);
    }
    expect(await call('POST', '/admin/auth/login', { at: limitedBase, json: { email: 'admin@carevia.test', password: PASSWORD } }), 429);
  });

  console.log(`\nALL ${passed} ADMIN CHECKS PASSED`);
} finally {
  for (const s of servers) s.close();
  await db.close();
}

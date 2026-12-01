/**
 * End-to-end API checks against a real PostgreSQL engine running in-process
 * (PGlite) with db/01-schema.sql loaded — no external database or password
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

import { toExtraction, type PrescriptionReader } from '../src/ai/prescription-reader.js';
import { createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import type { Db, Queryable } from '../src/db.js';
import { zonedDateTime, zonedIsoDate } from '../src/domain/zoned-time.js';

// ---------- setup ----------

const pg = new PGlite();
await pg.exec(await readFile(new URL('../db/01-schema.sql', import.meta.url), 'utf8'));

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
};

let readerCalls = 0;
const fakeReader: PrescriptionReader = {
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

async function start(reader: PrescriptionReader | null) {
  const server = createApp({ config, db, reader }).listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const { server, base } = await start(fakeReader);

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

  // --- accounts
  let ayesha = '';
  let ali = '';
  let other = '';
  await check('register, duplicate email, login, me, wrong password, logout', async () => {
    assert.equal(ok(await call('GET', '/health')).ok, true);
    const r = ok(await call('POST', '/auth/register', { json: { fullName: 'Ayesha Khan', email: 'Ayesha@Example.com', phone: '03001234567', password: 'Passw0rd!x', timeZone: 'UTC' } }), 201);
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
    ali = ok(await call('POST', '/auth/register', { json: { fullName: 'Ali Khan', email: 'ali@example.com', phone: '', password: 'Passw0rd!y', timeZone: 'Asia/Karachi' } }), 201).token;
    other = ok(await call('POST', '/auth/register', { json: { fullName: 'Other Person', email: 'other@example.com', phone: '', password: 'Passw0rd!z' } }), 201).token;
    assert.equal((await call('POST', '/auth/password-reset', { json: { email: 'ayesha@example.com' } })).body.error.code, 'password_reset_unavailable');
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

  // --- prescriptions
  await check('prescriptions: upload, private photo, AI read saved for review, candidates, delete', async () => {
    assert.equal((await call('POST', '/prescriptions', { token: ayesha, form: photoForm(Buffer.from('%PDF-1.4 fake')) })).status, 400);
    assert.equal((await call('POST', '/prescriptions', { token: ayesha, form: photoForm(Buffer.alloc(2 * 1024 * 1024, 1)) })).body.error.code, 'invalid_upload', 'size limit');
    const rx = ok(await call('POST', '/prescriptions', { token: ayesha, form: photoForm(PNG, { doctorName: 'Dr. Typed', issuedDate: '2026-11-20', notes: '' }) }), 201);
    assert.equal(rx.imageUri, `/prescriptions/${rx.id}/photo`);
    assert.equal(rx.doctorName, 'Dr. Typed');
    assert.equal(rx.notes, null);
    assert.equal((await call('GET', rx.imageUri, { token: ayesha })).status, 200);
    assert.equal((await call('GET', rx.imageUri, { token: other })).status, 404, 'photo is private');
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
  await check('caregivers: invitations, permissions, data sharing, dose marking, revoke', async () => {
    assert.equal((await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Me', caregiverEmail: 'ayesha@example.com', relationship: null, permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } } })).status, 400);
    const link = ok(await call('POST', '/care/links', { token: ayesha, json: { caregiverName: 'Ali', caregiverEmail: 'ALI@example.com', relationship: 'Family member', permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } } }), 201);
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
    assert.equal((await call('POST', '/care/invites/accept', { token: ali, json: { code } })).status, 404, 'single use');
    assert.equal(ok(await call('GET', '/care/caring', { token: ali })).length, 1);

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

    const events = ok(await call('GET', `/care/links/${link.id}/events`, { token: ayesha }));
    assert.ok(events.some((e: any) => e.type === 'invited') && events.some((e: any) => e.type === 'accepted'));
    for (let i = 1; i < events.length; i++) assert.ok(events[i - 1].at >= events[i].at, 'newest first');

    const revoked = ok(await call('POST', `/care/links/${link.id}/revoke`, { token: ayesha }));
    assert.equal(revoked.status, 'revoked');
    assert.equal((await call('GET', `/care/caring/${link.id}/view`, { token: ali })).status, 403, 'access ends immediately');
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

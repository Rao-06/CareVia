// Tests Medication History logic (Module 9) and the activeSince rule.
const assert = require('assert');

const { createLoader, instantTimers } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs: { 'expo-image-picker': {}, 'expo-secure-store': {} } });
const root = process.cwd();
instantTimers();

const H = load(resolve('@/features/history/logic/build-history', root));
const R = load(resolve('@/features/history/logic/date-range', root));
const F = load(resolve('@/features/history/utils/format', root));
const G = load(resolve('@/features/schedules/logic/generate-doses', root));
const { devPreviewMedicineService: medSvc } = load(resolve('@/features/medicines/services/dev-preview-medicine-service', root));

const iso = (y, mo, d, h = 0, mi = 0) => new Date(y, mo, d, h, mi).toISOString();
const NOW = new Date(2026, 10, 28, 12, 0); // Sat 28 Nov 2026, 12:00
const med = (id, extra = {}) => ({ id, name: 'Med ' + id, strength: '5 mg', doseAmount: '1 tablet', instructions: 'After meals', status: 'active', activeSince: iso(2026, 9, 1), ...extra });
const sched = (id, medicineId, extra = {}) => ({
  id, medicineId, type: 'fixed', times: ['08:00', '20:00'], frequency: { kind: 'daily' }, startDate: '2026-10-01', endDate: null, dueWindowMinutes: 60, activeFrom: iso(2026, 9, 1), ...extra,
});
const patient = { role: 'patient', userId: 'p1', name: 'Ayesha' };
const helper = { role: 'caregiver', userId: 'c1', name: 'Ali' };
const entry = (scheduleId, medicineId, day, time, action, recordedAt, recordedBy = patient, name = 'Med ' + medicineId) => ({
  doseId: `${scheduleId}@2026-11-${String(day).padStart(2, '0')}T${time}`,
  medicineId, scheduleId, medicineName: name, strength: '5 mg', doseAmount: '1 tablet',
  scheduledAt: iso(2026, 10, day, Number(time.slice(0, 2)), Number(time.slice(3))),
  action, recordedAt, recordedBy,
});

(async () => {
  // --- Basic period: 7 days, 2 doses a day; today's 20:00 is upcoming (left out), today's 08:00 is missed.
  const A = med('A');
  const sA = sched('sA', 'A');
  const log = [
    entry('sA', 'A', 27, '20:00', 'taken', iso(2026, 10, 27, 20, 5)),
    entry('sA', 'A', 26, '08:00', 'skipped', iso(2026, 10, 26, 8, 10)),
    entry('sA', 'A', 25, '20:00', 'taken', iso(2026, 10, 25, 23, 0), helper), // marked late by caregiver
    entry('sA', 'A', 10, '08:00', 'taken', iso(2026, 10, 10, 8, 0)), // outside 7-day period
  ];
  let all = H.buildHistory({ now: NOW, days: 7, schedules: [sA], medicines: [A], log });
  assert.strictEqual(all.length, 13, 'six full days + today morning');
  assert.ok(all.every((e) => e.status !== 'upcoming'));
  assert.strictEqual(all[0].day, '2026-11-28');
  assert.strictEqual(all[0].status, 'missed'); // 08:00 + 60 min < 12:00
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].dose.scheduledAt >= all[i].dose.scheduledAt, 'newest first');
  assert.strictEqual(all[all.length - 1].day, '2026-11-22');
  let c = H.countEntries(all);
  assert.deepStrictEqual(
    { taken: c.taken, skipped: c.skipped, missed: c.missed, due: c.due, counted: c.counted },
    { taken: 2, skipped: 1, missed: 10, due: 0, counted: 13 },
  );
  assert.ok(Math.abs(c.takenShare - 2 / 13) < 1e-9);
  const late = all.find((e) => e.dose.id === 'sA@2026-11-25T20:00');
  assert.strictEqual(late.dose.record.recordedBy.role, 'caregiver');
  assert.strictEqual(F.recordedLate(late.dose.scheduledAt, late.dose.dueWindowMinutes, late.dose.record), true);
  const onTime = all.find((e) => e.dose.id === 'sA@2026-11-27T20:00');
  assert.strictEqual(F.recordedLate(onTime.dose.scheduledAt, onTime.dose.dueWindowMinutes, onTime.dose.record), false);

  // 30 days includes the 10 Nov record
  all = H.buildHistory({ now: NOW, days: 30, schedules: [sA], medicines: [A], log });
  assert.ok(all.some((e) => e.dose.id === 'sA@2026-11-10T08:00' && e.status === 'taken'));

  // --- "Due" (within window) is shown but not counted
  const at0830 = new Date(2026, 10, 28, 8, 30);
  all = H.buildHistory({ now: at0830, days: 1, schedules: [sA], medicines: [A], log: [] });
  assert.strictEqual(all.length, 1);
  assert.strictEqual(all[0].status, 'due');
  c = H.countEntries(all);
  assert.strictEqual(c.counted, 0);
  assert.strictEqual(c.takenShare, null);
  // nothing before the first planned time
  assert.strictEqual(H.buildHistory({ now: new Date(2026, 10, 28, 7, 0), days: 1, schedules: [sA], medicines: [A], log: [] }).length, 0);

  // --- Schedule created 2 days ago: earlier days have no "missed" doses, but earlier records still show
  const sNew = sched('sA', 'A', { activeFrom: iso(2026, 10, 26, 9, 0) });
  all = H.buildHistory({ now: NOW, days: 7, schedules: [sNew], medicines: [A], log });
  assert.ok(!all.some((e) => e.status === 'missed' && e.day < '2026-11-26'), 'no missed before activeFrom');
  assert.ok(!all.some((e) => e.dose.id === 'sA@2026-11-26T08:00' && e.status === 'missed'));
  assert.ok(all.some((e) => e.dose.id === 'sA@2026-11-26T08:00' && e.status === 'skipped'), 'record before activeFrom kept');
  assert.ok(all.some((e) => e.dose.id === 'sA@2026-11-25T20:00' && e.status === 'taken'));

  // --- Medicine resumed yesterday 09:00: the stopped period is not missed (dashboard + history)
  const resumed = med('A', { activeSince: iso(2026, 10, 27, 9, 0) });
  all = H.buildHistory({ now: NOW, days: 7, schedules: [sA], medicines: [resumed], log: [] });
  assert.deepStrictEqual(all.map((e) => e.dose.id), ['sA@2026-11-28T08:00', 'sA@2026-11-27T20:00']);
  assert.strictEqual(G.dosesForDay(new Date(2026, 10, 27), [sA], new Map([['A', resumed]]), new Map()).length, 1);

  // --- Stopped medicine: only recorded doses appear
  const stopped = med('A', { status: 'stopped' });
  all = H.buildHistory({ now: NOW, days: 7, schedules: [sA], medicines: [stopped], log });
  assert.strictEqual(all.length, 3);
  assert.ok(all.every((e) => e.status === 'taken' || e.status === 'skipped'));
  assert.ok(all.every((e) => !e.medicineRemoved));

  // --- Deleted medicine (and schedule): records stay, using the saved copy of its name
  all = H.buildHistory({ now: NOW, days: 7, schedules: [], medicines: [], log: [entry('sX', 'X', 27, '08:00', 'taken', iso(2026, 10, 27, 8, 1), patient, 'Old medicine')] });
  assert.strictEqual(all.length, 1);
  assert.strictEqual(all[0].dose.medicineName, 'Old medicine');
  assert.strictEqual(all[0].medicineRemoved, true);

  // --- Renamed medicine: current name is shown for its records
  all = H.buildHistory({ now: NOW, days: 7, schedules: [], medicines: [med('A', { name: 'Renamed', status: 'stopped' })], log });
  assert.ok(all.every((e) => e.dose.medicineName === 'Renamed'));

  // --- Two medicines: breakdown + grouping
  const B = med('B', { strength: null });
  const sB = sched('sB', 'B', { times: ['09:00'] });
  all = H.buildHistory({ now: NOW, days: 2, schedules: [sA, sB], medicines: [A, B], log });
  const br = H.breakdownByMedicine(all);
  assert.deepStrictEqual(br.map((m) => [m.name, m.taken, m.skipped, m.missed]), [['Med A', 1, 0, 2], ['Med B', 0, 0, 2]]);
  const groups = H.groupByDay(all);
  assert.deepStrictEqual(groups.map((g) => [g.day, g.entries.length]), [['2026-11-28', 2], ['2026-11-27', 3]]);

  // --- Weekly schedule over 7 days
  const weekly = sched('sW', 'A', { times: ['08:00'], frequency: { kind: 'weekdays', days: [1] } }); // Mondays
  all = H.buildHistory({ now: NOW, days: 7, schedules: [weekly], medicines: [A], log: [] });
  assert.deepStrictEqual(all.map((e) => e.day), ['2026-11-23']);

  // --- Formatting
  assert.strictEqual(F.dayLabel('2026-11-28', NOW), 'Today');
  assert.strictEqual(F.dayLabel('2026-11-27', NOW), 'Yesterday');
  assert.strictEqual(F.dayLabel('2026-11-23', NOW), 'Monday, 23 November');
  assert.strictEqual(F.formatShare(2 / 3), '67%');
  assert.match(F.describeRecord({ action: 'taken', recordedAt: iso(2026, 10, 25, 23, 0), recordedBy: helper }, 'p1'), /^Marked as taken by Ali \(caregiver\) on 25 November 2026 at 11:00 PM$/);
  assert.match(F.describeRecord({ action: 'skipped', recordedAt: iso(2026, 10, 26, 8, 10), recordedBy: patient }, 'p1'), /^Marked as skipped by you/);
  const text = F.shareSummaryText({ patientName: 'Ayesha', from: H.periodStart(NOW, 7), to: NOW, days: 7, counts: H.countEntries(H.buildHistory({ now: NOW, days: 7, schedules: [sA], medicines: [A], log })), byMedicine: br, medicineName: null });
  assert.match(text, /Period: 22 November 2026 to 28 November 2026 \(7 days\)/);
  assert.match(text, /Marked as taken: 2 of 13 planned doses \(15%\)/);
  assert.match(text, /cannot confirm that a medicine was actually taken/);
  assert.match(text, /• Med A 5 mg: taken 1, skipped 0, missed 2/);
  const empty = F.shareSummaryText({ patientName: 'A', from: NOW, to: NOW, days: 7, counts: H.countEntries([]), byMedicine: [], medicineName: 'Med A' });
  assert.match(empty, /No past planned doses/);
  assert.match(empty, /Medicine: Med A/);
  assert.ok(!/By medicine/.test(empty));

  // --- Medicine service keeps activeSince on stop, resets it on resume
  const input = { name: 'X', strength: null, form: 'tablet', doseAmount: null, instructions: null, reason: null, prescribedBy: null, startDate: null, endDate: null, notes: null };
  const m = await medSvc.create('u1', input);
  assert.ok(m.activeSince);
  await new Promise((r) => setTimeout(r, 5));
  const s1 = await medSvc.setStatus('u1', m.id, 'stopped');
  assert.strictEqual(s1.activeSince, m.activeSince);
  const realNow = Date.now;
  Date.now = () => realNow() + 60000;
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.now() + 60000])); } static now() { return RealDate.now() + 60000; } };
  const s2 = await medSvc.setStatus('u1', m.id, 'active');
  global.Date = RealDate;
  Date.now = realNow;
  assert.ok(s2.activeSince > m.activeSince, 'resume moves activeSince');
  const s3 = await medSvc.setStatus('u1', m.id, 'active');
  assert.strictEqual(s3.activeSince, s2.activeSince, 'already active: unchanged');

  // --- Module 11: date ranges (Today, Yesterday, 7 / 30 / 90 days, custom)
  {
    const A = med('A');
    const sA = sched('sA', 'A');
    const log = [
      entry('sA', 'A', 27, '20:00', 'taken', iso(2026, 10, 27, 20, 5)),
      entry('sA', 'A', 26, '08:00', 'skipped', iso(2026, 10, 26, 8, 10)),
      entry('sA', 'A', 10, '08:00', 'taken', iso(2026, 10, 10, 8, 0)),
    ];
    const custom = { from: '2026-11-01', to: '2026-11-15' };
    assert.deepStrictEqual(R.rangeFor('today', NOW, custom), { from: '2026-11-28', to: '2026-11-28' });
    assert.deepStrictEqual(R.rangeFor('yesterday', NOW, custom), { from: '2026-11-27', to: '2026-11-27' });
    assert.deepStrictEqual(R.rangeFor('7', NOW, custom), { from: '2026-11-22', to: '2026-11-28' });
    assert.deepStrictEqual(R.rangeFor('30', NOW, custom), { from: '2026-10-30', to: '2026-11-28' });
    assert.strictEqual(R.rangeDays(R.rangeFor('90', NOW, custom)), 90);
    assert.deepStrictEqual(R.rangeFor('custom', NOW, custom), custom);
    // Labels
    assert.strictEqual(R.describeRange({ from: '2026-11-28', to: '2026-11-28' }, NOW), 'Today');
    assert.strictEqual(R.describeRange({ from: '2026-11-27', to: '2026-11-27' }, NOW), 'Yesterday');
    assert.strictEqual(R.describeRange(R.rangeFor('7', NOW, custom), NOW), 'Last 7 days');
    assert.strictEqual(R.describeRange(custom, NOW), '1 to 15 November 2026');
    assert.strictEqual(R.describeRange({ from: '2026-10-25', to: '2026-11-05' }, NOW), '25 October 2026 to 5 November 2026');
    assert.strictEqual(R.describeRange({ from: '2026-11-20', to: '2026-11-20' }, NOW), '20 November 2026');
    // Validation
    assert.strictEqual(R.validateRange(custom, NOW), null);
    assert.match(R.validateRange({ from: null, to: '2026-11-02' }, NOW), /start date and an end date/);
    assert.match(R.validateRange({ from: '2026-11-10', to: '2026-11-02' }, NOW), /cannot be before/);
    assert.match(R.validateRange({ from: '2026-12-01', to: '2026-12-02' }, NOW), /future/);
    assert.match(R.validateRange({ from: '2025-01-01', to: '2026-11-28' }, NOW), /366 days or fewer/);
    assert.strictEqual(R.validateRange({ from: '2025-11-28', to: '2026-11-28' }, NOW), null, 'exactly 366 days is allowed');
    // Months
    assert.deepStrictEqual(R.thisMonth(NOW), { from: '2026-11-01', to: '2026-11-28' });
    assert.deepStrictEqual(R.lastMonth(NOW), { from: '2026-10-01', to: '2026-10-31' });
    assert.deepStrictEqual(R.lastMonth(new Date(2027, 0, 15)), { from: '2026-12-01', to: '2026-12-31' }, 'across the year');

    // Yesterday only: both of 27 Nov's doses, nothing else
    let r = H.buildHistory({ now: NOW, range: R.rangeFor('yesterday', NOW, custom), schedules: [sA], medicines: [A], log });
    assert.deepStrictEqual(r.map((e) => [e.dose.id, e.status]), [['sA@2026-11-27T20:00', 'taken'], ['sA@2026-11-27T08:00', 'missed']]);
    // Today: 08:00 missed (past its window), 20:00 still upcoming -> left out; never "missed" in advance
    r = H.buildHistory({ now: NOW, range: R.rangeFor('today', NOW, custom), schedules: [sA], medicines: [A], log });
    assert.deepStrictEqual(r.map((e) => [e.dose.id, e.status]), [['sA@2026-11-28T08:00', 'missed']]);
    // Custom range in the past: only records from those dates (both ends included)
    r = H.buildHistory({ now: NOW, range: { from: '2026-11-10', to: '2026-11-10' }, schedules: [sA], medicines: [A], log });
    assert.deepStrictEqual(r.map((e) => [e.dose.id, e.status]), [['sA@2026-11-10T20:00', 'missed'], ['sA@2026-11-10T08:00', 'taken']]);
    r = H.buildHistory({ now: NOW, range: { from: '2026-11-25', to: '2026-11-26' }, schedules: [sA], medicines: [A], log });
    assert.ok(r.every((e) => e.day >= '2026-11-25' && e.day <= '2026-11-26'));
    assert.strictEqual(r.length, 4);
    // "days" and the matching range give the same result
    assert.deepStrictEqual(
      H.buildHistory({ now: NOW, days: 7, schedules: [sA], medicines: [A], log }).map((e) => e.dose.id),
      H.buildHistory({ now: NOW, range: R.lastDays(NOW, 7), schedules: [sA], medicines: [A], log }).map((e) => e.dose.id),
    );
  }

  console.log('ALL HISTORY CHECKS PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

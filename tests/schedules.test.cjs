const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
global.setTimeout = ((orig) => (fn, ms) => orig(fn, ms === 5 ? 5 : 0))(setTimeout);
const date = load('src/utils/date.ts', {});
const time = load('src/utils/time.ts', {});
const consts = load('src/features/schedules/constants.ts', {});
const gen = load('src/features/schedules/logic/generate-doses.ts', { '@/utils/date': date, '@/utils/time': time, '../types': {} });
const desc = load('src/features/schedules/logic/describe-schedule.ts', { '@/utils/date': date, '@/utils/time': time, '../constants': consts, '../types': {} });
const rules = load('src/validation/rules.ts', {});
const v = load('src/validation/schedule.ts', { '@/features/schedules/constants': consts, '@/features/schedules/types': {}, '@/utils/date': date, '@/utils/time': time, './rules': rules });
const status = load('src/features/dashboard/logic/dose-status.ts', {});

// time utils
assert.strictEqual(time.formatTimeOfDay('00:05'), '12:05 AM');
assert.strictEqual(time.formatTimeOfDay('20:00'), '8:00 PM');
assert.deepStrictEqual(time.normaliseTimes(['20:00', '08:00', '20:00']), ['08:00', '20:00']);
assert.ok(!time.isValidTimeOfDay('24:00'));
assert.ok(time.isValidTimeOfDay('23:59'));

// occursOn: 2026-12-01 is a Tuesday
const base = { type: 'fixed', startDate: '2026-12-01', endDate: null };
assert.strictEqual(new Date(2026, 11, 1).getDay(), 2);
assert.ok(gen.occursOn({ ...base, frequency: { kind: 'daily' } }, '2026-12-01'));
assert.ok(!gen.occursOn({ ...base, frequency: { kind: 'daily' } }, '2026-11-30'));
assert.ok(!gen.occursOn({ ...base, endDate: '2026-12-05', frequency: { kind: 'daily' } }, '2026-12-06'));
assert.ok(gen.occursOn({ ...base, endDate: '2026-12-05', frequency: { kind: 'daily' } }, '2026-12-05'));
assert.ok(gen.occursOn({ ...base, frequency: { kind: 'weekdays', days: [2, 5] } }, '2026-12-01'));
assert.ok(!gen.occursOn({ ...base, frequency: { kind: 'weekdays', days: [2, 5] } }, '2026-12-02'));
assert.ok(gen.occursOn({ ...base, frequency: { kind: 'weekdays', days: [2, 5] } }, '2026-12-04'));
const every3 = { ...base, frequency: { kind: 'interval', everyDays: 3 } };
assert.deepStrictEqual(
  ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07'].map((d) => gen.occursOn(every3, d)),
  [true, false, false, true, true],
);
assert.ok(gen.occursOn({ ...base, startDate: '2026-03-01', frequency: { kind: 'interval', everyDays: 7 } }, '2026-03-29'));
assert.ok(!gen.occursOn({ ...base, type: 'as_needed', frequency: { kind: 'daily' } }, '2026-12-01'));

// dosesForDay
const med = (id, st = 'active') => ({ id, name: 'Med ' + id, strength: '5 mg', doseAmount: '1 tablet', instructions: 'After meals', status: st, activeSince: '2020-01-01T00:00:00.000Z' });
const sched = (id, medicineId, times, activeFrom) => ({
  id, medicineId, type: 'fixed', times, frequency: { kind: 'daily' }, startDate: '2026-12-01', endDate: null, dueWindowMinutes: 30, activeFrom,
});
const day = new Date(2026, 11, 1, 15, 0);
const meds = new Map([['a', med('a')], ['b', med('b')], ['c', med('c', 'stopped')]]);
const createdAt3pm = new Date(2026, 11, 1, 15, 0).toISOString();
const old = new Date(2026, 10, 1).toISOString();
const schedules = [
  sched('s1', 'a', ['08:00', '20:00'], old),
  sched('s2', 'b', ['09:00', '21:00'], createdAt3pm),
  sched('s3', 'c', ['10:00'], old),
  sched('s4', 'zzz', ['10:00'], old),
];
let doses = gen.dosesForDay(day, schedules, meds, new Map());
assert.deepStrictEqual(doses.map((d) => d.id), ['s1@2026-12-01T08:00', 's1@2026-12-01T20:00', 's2@2026-12-01T21:00']);
assert.strictEqual(doses[0].dueWindowMinutes, 30);
assert.strictEqual(doses[0].doseAmount, '1 tablet');
assert.strictEqual(doses[0].instructions, 'After meals');
const recs = new Map([['s2@2026-12-01T09:00', { action: 'taken', recordedAt: day.toISOString() }]]);
doses = gen.dosesForDay(day, schedules, meds, recs);
assert.strictEqual(doses.length, 4);
assert.strictEqual(doses.find((d) => d.id === 's2@2026-12-01T09:00').record.action, 'taken');
assert.strictEqual(gen.dosesForDay(new Date(2026, 11, 2), schedules, meds, new Map()).length, 4);

// status with the schedule's own window (30 min)
const d8 = gen.dosesForDay(day, schedules, meds, new Map())[0];
assert.strictEqual(status.getDoseStatus(d8, new Date(2026, 11, 1, 8, 29)), 'due');
assert.strictEqual(status.getDoseStatus(d8, new Date(2026, 11, 1, 8, 30)), 'missed');
assert.strictEqual(status.getDoseStatus(d8, new Date(2026, 11, 1, 7, 59)), 'upcoming');

// nextDoseTimes
const daily = { type: 'fixed', times: ['08:00', '20:00'], frequency: { kind: 'daily' }, startDate: '2026-12-01', endDate: null };
const nxt = gen.nextDoseTimes(daily, new Date(2026, 11, 1, 12, 0), 3);
assert.deepStrictEqual(nxt.map((d) => [d.getDate(), d.getHours()]), [[1, 20], [2, 8], [2, 20]]);
assert.deepStrictEqual(gen.nextDoseTimes({ ...daily, endDate: '2026-12-01', times: ['08:00'] }, new Date(2026, 11, 1, 12, 0), 3), []);
assert.strictEqual(gen.nextDoseTimes({ ...daily, startDate: '2027-01-10' }, new Date(2026, 11, 1), 1)[0].getMonth(), 0);

// descriptions
assert.strictEqual(desc.describeFrequency({ frequency: { kind: 'weekdays', days: [4, 1] } }), 'Mondays and Thursdays');
assert.strictEqual(desc.describeTimes(['08:00', '14:00', '20:00']), '8:00 AM, 2:00 PM and 8:00 PM');
assert.strictEqual(desc.describeDueWindow(120), '2 hours');
assert.strictEqual(desc.describeUpcoming(new Date(2026, 11, 2, 8, 0), new Date(2026, 11, 1, 12)), 'Tomorrow, 8:00 AM');

// validation
const fv = { type: 'fixed', times: ['08:00'], frequencyKind: 'daily', weekdays: [], everyDays: 2, startDate: '2026-12-01', endDate: null, dueWindowMinutes: 60 };
assert.deepStrictEqual(v.validateScheduleForm(fv), {});
assert.ok(v.validateScheduleForm({ ...fv, times: [] }).times);
assert.deepStrictEqual(v.validateScheduleForm({ ...fv, type: 'as_needed', times: [] }), {});
assert.ok(v.validateScheduleForm({ ...fv, frequencyKind: 'weekdays' }).weekdays);
assert.ok(v.validateScheduleForm({ ...fv, startDate: null }).startDate);
assert.ok(v.validateScheduleForm({ ...fv, endDate: '2026-11-30' }).endDate);
assert.ok(v.validateScheduleForm({ ...fv, times: Array.from({ length: 9 }, (_, i) => `0${i}:00`) }).times);
assert.deepStrictEqual(v.toScheduleInput({ ...fv, frequencyKind: 'weekdays', weekdays: [5, 1] }).frequency, { kind: 'weekdays', days: [1, 5] });
assert.deepStrictEqual(v.toScheduleInput({ ...fv, type: 'as_needed', times: ['08:00'] }).times, []);

(async () => {
  const svc = load('src/features/schedules/services/dev-preview-schedule-service.ts', { '../types': {} }).devPreviewScheduleService;
  const input = { type: 'fixed', times: ['08:00'], frequency: { kind: 'daily' }, startDate: '2026-12-01', endDate: null, dueWindowMinutes: 60 };
  const s1 = await svc.save('u1', 'm1', input);
  await new Promise((r) => setTimeout(r, 5));
  const s2 = await svc.save('u1', 'm1', { ...input, dueWindowMinutes: 120 });
  assert.strictEqual(s2.id, s1.id);
  assert.strictEqual(s2.activeFrom, s1.activeFrom);
  const s3 = await svc.save('u1', 'm1', { ...input, times: ['09:00'] });
  assert.notStrictEqual(s3.activeFrom, s1.activeFrom);
  assert.strictEqual((await svc.list('u1')).length, 1);
  assert.strictEqual((await svc.list('u2')).length, 0);
  await svc.removeForMedicine('u1', 'm1');
  assert.strictEqual((await svc.list('u1')).length, 0);

  const log = load('src/features/schedules/services/dev-preview-dose-log-service.ts', { '../types': {} }).devPreviewDoseLogService;
  const e = { doseId: 'd1', medicineId: 'm1', scheduleId: 's', scheduledAt: 'x', action: 'taken', recordedAt: 'y' };
  await log.record('u1', e);
  await log.record('u1', { ...e, action: 'skipped' });
  assert.deepStrictEqual((await log.list('u1')).map((x) => x.action), ['skipped']);
  await log.clear('u1', 'd1');
  assert.strictEqual((await log.list('u1')).length, 0);
  console.log('ALL SCHEDULING CHECKS PASSED');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

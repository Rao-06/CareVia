const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
const date = load('src/utils/date.ts', {});
const time = load('src/utils/time.ts', {});
const gen = load('src/features/schedules/logic/generate-doses.ts', { '@/utils/date': date, '@/utils/time': time, '../types': {} });
const consts = load('src/features/reminders/constants.ts', { './types': {} });
const plan = load('src/features/reminders/logic/plan-reminders.ts', {
  '@/features/medicines/types': {},
  '@/features/schedules/logic/generate-doses': gen,
  '@/features/schedules/types': {},
  '@/types/dose': {},
  '@/utils/date': date,
  '../constants': consts,
  '../types': {},
}).planReminders;

const med = (id, name, st = 'active') => ({ id, name, strength: '5 mg', doseAmount: '1 tablet', instructions: null, status: st });
const sched = (id, medicineId, times, extra = {}) => ({
  id, medicineId, type: 'fixed', times, frequency: { kind: 'daily' }, startDate: '2026-12-01', endDate: null,
  dueWindowMinutes: 60, activeFrom: new Date(2026, 10, 1).toISOString(), ...extra,
});
const settings = { ...consts.DEFAULT_REMINDER_SETTINGS };
const now = new Date(2026, 11, 1, 10, 0); // Tue 1 Dec 2026, 10:00
const meds = new Map([['a', med('a', 'Alpha')], ['b', med('b', 'Beta')], ['c', med('c', 'Gamma', 'stopped')]]);

// defaults: privacy first
assert.strictEqual(settings.showMedicineNames, false);
assert.strictEqual(settings.enabled, true);

// one day only, to keep counts simple
const oneDay = (extra = {}) => ({ startDate: '2026-12-01', endDate: '2026-12-01', ...extra });
let schedules = [sched('s1', 'a', ['08:00', '20:00'], oneDay()), sched('s2', 'b', ['20:00'], oneDay()), sched('s3', 'c', ['21:00'], oneDay())];
let out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings });
// 08:00 already passed (no dose reminder; follow-up 08:30 also passed). 20:00 grouped: 1 dose reminder + 1 follow-up. Stopped med: nothing.
assert.deepStrictEqual(out.map((r) => [r.kind, r.fireAt.getHours(), r.fireAt.getMinutes(), r.doseIds.length]), [['dose', 20, 0, 2], ['follow-up', 20, 30, 2]]);
assert.ok(out.every((r) => r.id.startsWith(consts.REMINDER_ID_PREFIX)));
// names hidden by default
assert.strictEqual(out[0].title, 'Time for your medicine');
assert.ok(!out[0].body.includes('Alpha') && !out[0].body.includes('Beta'));
assert.ok(out[0].body.includes('2 medicines') && out[0].body.includes('8:00 PM'));
// names shown when allowed (with patient-entered strength and amount)
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings: { ...settings, showMedicineNames: true } });
assert.strictEqual(out[0].title, 'Time for your 8:00 PM medicines');
assert.ok(out[0].body.includes('Alpha (5 mg, 1 tablet)') && out[0].body.includes('Beta'));

// a dose that is due now (09:45) still gets its follow-up (10:15), not a first reminder
schedules = [sched('s1', 'a', ['09:45'], oneDay())];
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings });
assert.deepStrictEqual(out.map((r) => [r.kind, r.fireAt.getHours(), r.fireAt.getMinutes()]), [['follow-up', 10, 15]]);
// ...but not once it is marked taken or skipped
const rec = new Map([[gen.doseIdFor('s1', '2026-12-01', '09:45'), { action: 'taken', recordedAt: now.toISOString() }]]);
assert.deepStrictEqual(plan({ now, schedules, medicinesById: meds, records: rec, settings }), []);
// follow-up never after the dose would count as missed (window 30 <= follow-up 30)
schedules = [sched('s1', 'a', ['20:00'], oneDay({ dueWindowMinutes: 30 }))];
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings });
assert.deepStrictEqual(out.map((r) => r.kind), ['dose']);
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings: { ...settings, followUpMinutes: 15 } });
assert.deepStrictEqual(out.map((r) => r.kind), ['dose', 'follow-up']);
// follow-up off
out = plan({ now, schedules: [sched('s1', 'a', ['20:00'], oneDay())], medicinesById: meds, records: new Map(), settings: { ...settings, followUpEnabled: false } });
assert.deepStrictEqual(out.map((r) => r.kind), ['dose']);
// master switch off
assert.deepStrictEqual(plan({ now, schedules, medicinesById: meds, records: new Map(), settings: { ...settings, enabled: false } }), []);

// window: daily ongoing schedule -> today 20:00 + next 7 days at 20:00 (dose + follow-up each)
schedules = [sched('s1', 'a', ['20:00'])];
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings });
const doseDays = out.filter((r) => r.kind === 'dose').map((r) => r.fireAt.getDate());
assert.deepStrictEqual(doseDays, [1, 2, 3, 4, 5, 6, 7, 8]);
assert.ok(out.every((r) => r.fireAt > now));
// sorted
for (let i = 1; i < out.length; i++) assert.ok(out[i].fireAt >= out[i - 1].fireAt);
// cap at 60 (8 times/day x 8 days x 2 = 128 candidates)
schedules = [sched('s1', 'a', ['11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'])];
out = plan({ now, schedules, medicinesById: meds, records: new Map(), settings });
assert.strictEqual(out.length, consts.MAX_SCHEDULED_REMINDERS);
assert.strictEqual(out[0].fireAt.getHours(), 11); // earliest kept
// unique ids
assert.strictEqual(new Set(out.map((r) => r.id)).size, out.length);
console.log('ALL REMINDER CHECKS PASSED');

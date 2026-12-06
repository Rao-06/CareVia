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

// Module 6: reminders follow the data. The provider re-plans whenever these inputs change.
const at = (list) => list.filter((r) => r.kind === 'dose').map((r) => `${r.fireAt.getDate()} ${r.fireAt.getHours()}:${String(r.fireAt.getMinutes()).padStart(2, '0')}`);
const twoDays = { startDate: '2026-12-01', endDate: '2026-12-02' };
const before = plan({ now, schedules: [sched('s1', 'a', ['20:00'], twoDays)], medicinesById: meds, records: new Map(), settings });
assert.deepStrictEqual(at(before), ['1 20:00', '2 20:00']);
// schedule edited: new times replace the old ones (no stale 20:00 left behind)
const edited = plan({ now, schedules: [sched('s1', 'a', ['13:00', '21:30'], twoDays)], medicinesById: meds, records: new Map(), settings });
assert.deepStrictEqual(at(edited), ['1 13:00', '1 21:30', '2 13:00', '2 21:30']);
// schedule removed -> nothing
assert.deepStrictEqual(plan({ now, schedules: [], medicinesById: meds, records: new Map(), settings }), []);
// medicine stopped -> nothing
const stopped = new Map([['a', med('a', 'Alpha', 'stopped')]]);
assert.deepStrictEqual(plan({ now, schedules: [sched('s1', 'a', ['20:00'], twoDays)], medicinesById: stopped, records: new Map(), settings }), []);
// medicine deleted (no longer loaded) -> nothing, even if a schedule row lingers
assert.deepStrictEqual(plan({ now, schedules: [sched('s1', 'a', ['20:00'], twoDays)], medicinesById: new Map(), records: new Map(), settings }), []);
// "only when needed" -> nothing
assert.deepStrictEqual(plan({ now, schedules: [sched('s1', 'a', [], { ...twoDays, type: 'as_needed' })], medicinesById: meds, records: new Map(), settings }), []);
// end date respected: nothing after 2 December
assert.ok(before.every((r) => r.fireAt.getDate() <= 2 || r.fireAt.getMonth() !== 11));
// start date in the future: first reminder on the start day
const later = plan({ now, schedules: [sched('s1', 'a', ['08:00'], { startDate: '2026-12-05', endDate: '2026-12-06' })], medicinesById: meds, records: new Map(), settings });
assert.deepStrictEqual(at(later), ['5 8:00', '6 8:00']);

// Module 7: demo call flag. Off by default; needs both Premium (callsAllowed) and the switch; never on follow-ups.
assert.strictEqual(settings.demoCallEnabled, false);
const callPlan = (callsAllowed, demoCallEnabled) =>
  plan({ now, schedules: [sched('s1', 'a', ['20:00'], oneDay())], medicinesById: meds, records: new Map(), settings: { ...settings, demoCallEnabled }, callsAllowed });
assert.deepStrictEqual(callPlan(true, true).map((r) => [r.kind, r.call]), [['dose', true], ['follow-up', false]]);
assert.ok(callPlan(false, true).every((r) => !r.call), 'Basic: never a call, even if the setting is on');
assert.ok(callPlan(true, false).every((r) => !r.call), 'Premium with the switch off: no call');
assert.ok(plan({ now, schedules: [sched('s1', 'a', ['20:00'], oneDay())], medicinesById: meds, records: new Map(), settings: { ...settings, demoCallEnabled: true } }).every((r) => !r.call), 'not allowed unless stated');
// both reminders carry the dose time (the call screen looks the doses up by it)
assert.ok(callPlan(true, true).every((r) => r.doseTime === new Date(2026, 11, 1, 20, 0).toISOString()));
// Module 14: reminder settings saved on the phone, per account. Damaged or odd entries fall back to the
// private defaults, so nothing (e.g. names on the lock screen) is ever switched on by accident.
const stored = load('src/features/reminders/logic/stored-settings.ts', { '../constants': consts, '../types': {} });
const D = consts.DEFAULT_REMINDER_SETTINGS;
const mine = { enabled: false, showMedicineNames: true, followUpEnabled: false, followUpMinutes: 15, demoCallEnabled: true, alarmSound: true };
assert.deepStrictEqual(stored.parseStoredSettings(stored.serializeSettings(mine)), mine, 'round trip');
assert.deepStrictEqual(stored.parseStoredSettings(null), D);
assert.deepStrictEqual(stored.parseStoredSettings('not json'), D);
assert.deepStrictEqual(stored.parseStoredSettings('[1,2]'), D);
assert.deepStrictEqual(stored.parseStoredSettings('null'), D);
assert.deepStrictEqual(stored.parseStoredSettings('{"showMedicineNames":"yes","followUpMinutes":999}'), D, 'wrong types ignored');
assert.deepStrictEqual(stored.parseStoredSettings('{"enabled":false}'), { ...D, enabled: false }, 'older entry: missing fields use defaults');
assert.strictEqual(D.alarmSound, false, 'alarm sound is off until the patient turns it on');
assert.strictEqual(stored.parseStoredSettings('{"alarmSound":"yes"}').alarmSound, false, 'only a real true turns the alarm on');
assert.strictEqual(stored.parseStoredSettings('{"alarmSound":true}').alarmSound, true);
assert.strictEqual(stored.settingsKey('6f1c-ab_9.x'), 'carevia.reminder-settings.6f1c-ab_9.x');
assert.strictEqual(stored.settingsKey('a/b c'), 'carevia.reminder-settings.a_b_c', 'only characters the secure store allows');
assert.notStrictEqual(stored.settingsKey('user-1'), stored.settingsKey('user-2'), 'one entry per account');

// Taken / Skip buttons on reminders
const ra = load('src/features/reminders/logic/reminder-actions.ts', {
  '@/features/medicines/types': {},
  '@/features/schedules/logic/generate-doses': gen,
  '@/features/schedules/types': {},
  '@/types/dose': {},
});
assert.strictEqual(ra.doseActionFor(ra.DOSE_ACTION_TAKEN), 'taken');
assert.strictEqual(ra.doseActionFor(ra.DOSE_ACTION_SKIP), 'skipped');
assert.strictEqual(ra.doseActionFor('expo.modules.notifications.actions.DEFAULT'), null, 'a plain tap marks nothing');
const btnSchedules = [sched('s1', 'a', ['20:00'], oneDay()), sched('s2', 'b', ['20:00'], oneDay())];
const btnReminder = plan({ now, schedules: btnSchedules, medicinesById: meds, records: new Map(), settings })[0];
const pressed = ra.toReminderDoseAction('n1', ra.DOSE_ACTION_TAKEN, { doseIds: btnReminder.doseIds, doseTime: btnReminder.doseTime });
assert.deepStrictEqual([pressed.action, pressed.doseIds.length], ['taken', 2]);
assert.strictEqual(ra.toReminderDoseAction('n1', ra.DOSE_ACTION_TAKEN, { doseTime: btnReminder.doseTime }), null, 'no doses: nothing to mark');
assert.strictEqual(ra.toReminderDoseAction('n1', ra.DOSE_ACTION_TAKEN, { doseIds: ['x'], doseTime: 'nope' }), null);
let found = ra.dosesForReminderAction(pressed, btnSchedules, meds, new Map());
assert.deepStrictEqual(found.map((d) => d.medicineId).sort(), ['a', 'b']);
// A dose already marked in the app is left as it is
found = ra.dosesForReminderAction(pressed, btnSchedules, meds, new Map([[btnReminder.doseIds[0], { action: 'skipped' }]]));
assert.strictEqual(found.length, 1);

// Caregiver phone: reminders for the person they care for (no Taken/Skip buttons)
const care = load('src/features/reminders/logic/plan-care-reminders.ts', {
  '@/types/dose': {}, '@/utils/date': date, '../constants': consts, '../types': {},
}).planCareReminders;
{
  const at = (h) => new Date(2026, 11, 1, h, 0).toISOString();
  const dose = (id, h, record = null) => ({ id, medicineName: 'Alpha', doseAmount: '1 tablet', scheduledAt: at(h), dueWindowMinutes: 60, record });
  const people = [{ linkId: 'L1', name: 'Ammi Jan', doses: [dose('d1', 8), dose('d2', 21), dose('d3', 21), dose('d4', 14, { action: 'taken' })] }];
  const out = care(now, people, { ...settings, followUpEnabled: false });
  assert.strictEqual(out.length, 1); // 8:00 is past, 14:00 is marked, 21:00 grouped into one
  assert.deepStrictEqual(out[0].doseIds, []);
  assert.ok(out[0].title.startsWith("Time for Ammi's"));
  assert.ok(!out[0].body.includes('Alpha')); // names hidden by default
  assert.ok(care(now, people, { ...settings, showMedicineNames: true, followUpEnabled: false })[0].body.includes('Alpha'));
  assert.strictEqual(care(now, people, { ...settings, enabled: false }).length, 0);
}

// Caregiver phone: announce only medicines it has not seen before
{
  const nm = load('src/features/reminders/logic/new-medicines.ts', {});
  const a = { id: 'a', name: 'Alpha' }, b = { id: 'b', name: 'Beta' };
  assert.deepStrictEqual(nm.findNewMedicines(null, [a]).added, [], 'first look: remember, announce nothing');
  assert.deepStrictEqual(nm.findNewMedicines(['a'], [a, b]).added, [b]);
  assert.deepStrictEqual(nm.findNewMedicines(['a', 'b'], [a]).remember, ['a']);
  assert.strictEqual(nm.newMedicineNotice('Ammi Jan', [b], false).title, 'Ammi added a new medicine');
  assert.ok(!nm.newMedicineNotice('Ammi Jan', [b], false).body.includes('Beta'), 'names hidden unless chosen');
  assert.ok(nm.newMedicineNotice('Ammi Jan', [a, b], true).body.startsWith('Alpha, Beta'));
}
console.log('ALL REMINDER CHECKS PASSED');

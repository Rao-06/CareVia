// Home: the 7-day chart summary, the streak, and medicines ending soon.
const assert = require('assert');

const { createLoader } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs: { 'expo-image-picker': {}, 'expo-secure-store': {} } });
const W = load(resolve('@/features/dashboard/logic/weekly-adherence', process.cwd()));

const NOW = new Date(2026, 11, 4, 15, 0); // Friday 4 December 2026
const iso = (d) => `2026-12-${String(d).padStart(2, '0')}`;
const entry = (day, status) => ({ day: iso(day), status, dose: {}, medicineRemoved: false });
const nov = (day, status) => ({ day: `2026-11-${day}`, status, dose: {}, medicineRemoved: false });

// Days, oldest first, ending today
let week = W.summariseWeek([], NOW);
assert.deepStrictEqual(week.days.map((d) => d.day), ['2026-11-28', '2026-11-29', '2026-11-30', iso(1), iso(2), iso(3), iso(4)]);
assert.deepStrictEqual(week.days.map((d) => d.label), ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
assert.deepStrictEqual(week.days.map((d) => d.isToday), [false, false, false, false, false, false, true]);
assert.deepStrictEqual([week.counted, week.takenShare, week.streak], [0, null, 0], 'nothing counted yet');

// Counts; "due" doses are shown but never counted
week = W.summariseWeek(
  [
    entry(4, 'taken'),
    entry(4, 'due'),
    entry(3, 'taken'),
    entry(3, 'taken'),
    entry(2, 'taken'),
    // 1 December: nothing planned (passed over by the streak)
    nov(30, 'taken'),
    nov(29, 'missed'),
    nov(29, 'skipped'),
    nov(20, 'missed'), // outside the week
  ],
  NOW,
);
const today = week.days[6];
assert.deepStrictEqual([today.taken, today.due, today.counted], [1, 1, 1]);
assert.deepStrictEqual([week.taken, week.skipped, week.missed, week.counted], [5, 1, 1, 7]);
assert.strictEqual(week.takenShare, 5 / 7);
assert.strictEqual(week.streak, 3, '3, 2 and 30 Nov all taken; 1 Dec had nothing; 29 Nov had a miss');

// A skipped dose breaks the streak too
assert.strictEqual(W.summariseWeek([entry(3, 'skipped'), entry(2, 'taken')], NOW).streak, 0);

// Ending soon: active medicines with an end date in the next 7 days, soonest first
const med = (id, name, endDate, status = 'active') => ({ id, name, endDate, status });
const ending = W.medicinesEndingSoon(
  [
    med('a', 'Zinc', iso(11)),
    med('b', 'Amoxicillin', iso(4)),
    med('c', 'Iron', iso(5)),
    med('d', 'Old', iso(3)),
    med('e', 'Later', iso(12)),
    med('f', 'Stopped', iso(5), 'stopped'),
    med('g', 'Ongoing', null),
  ],
  NOW,
);
assert.deepStrictEqual(ending.map((e) => [e.medicine.id, e.daysLeft]), [['b', 0], ['c', 1], ['a', 7]]);

// Today by time of day: Morning 05–12, Afternoon 12–17, Evening 17–21, Night 21–05
const P = load(resolve('@/features/dashboard/logic/today-by-period', process.cwd()));
const at = (h, m, status, id) => ({ dose: { id, scheduledAt: new Date(2026, 11, 4, h, m).toISOString() }, status });
const parts = P.todayByPeriod([at(8, 0, 'taken', 'a'), at(11, 59, 'missed', 'b'), at(13, 0, 'taken', 'c'), at(22, 0, 'upcoming', 'd'), at(1, 0, 'taken', 'e')]);
assert.deepStrictEqual(parts.map((p) => [p.period.key, p.doses.map((d) => d.dose.id), p.taken]), [
  ['morning', ['a', 'b'], 1],
  ['afternoon', ['c'], 1],
  ['evening', [], 0],
  ['night', ['d', 'e'], 1],
]);

console.log('ALL DASHBOARD WEEK CHECKS PASSED');

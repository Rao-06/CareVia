// Module 5: scheduling by part of the day (Morning / Afternoon / Evening / Night).
const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
const date = load('src/utils/date.ts', {});
const time = load('src/utils/time.ts', {});
const consts = load('src/features/schedules/constants.ts', {});
const desc = load('src/features/schedules/logic/describe-schedule.ts', { '@/utils/date': date, '@/utils/time': time, '../constants': consts, '../types': {} });
const tod = load('src/features/schedules/logic/time-of-day.ts', { '@/utils/time': time, '../constants': consts, './describe-schedule': desc });
const course = load('src/features/medicines/utils/course.ts', { '@/utils/date': date, '../types': {} });

// Presets: the prompt's example times, all inside their own part of the day
assert.deepStrictEqual(consts.DAY_PERIODS.map((p) => p.key), ['morning', 'afternoon', 'evening', 'night']);
for (const p of consts.DAY_PERIODS) {
  for (const t of p.presets) assert.strictEqual(tod.periodOf(t), p.key, `${t} is ${p.key}`);
}
assert.deepStrictEqual(consts.DAY_PERIODS[0].presets, ['06:00', '07:00', '08:00', '09:00']);
assert.deepStrictEqual(consts.DAY_PERIODS[3].presets, ['21:00', '22:00', '23:00']);

// Boundaries; before 5 AM counts as Night
assert.deepStrictEqual(['05:00', '11:59', '12:00', '16:59', '17:00', '20:59', '21:00', '23:59', '00:30', '04:59'].map((t) => tod.periodOf(t)),
  ['morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night', 'night', 'night']);
assert.strictEqual(tod.periodRange('morning'), '5:00 AM – 12:00 PM');
assert.strictEqual(tod.periodRange('night'), '9:00 PM – 5:00 AM');

// Grouping: every part listed; Night ordered across midnight
const groups = tod.groupByPeriod(['01:00', '08:00', '07:30', '22:00', '13:00']);
assert.deepStrictEqual(groups.map((g) => [g.period.key, g.times]), [
  ['morning', ['07:30', '08:00']], ['afternoon', ['13:00']], ['evening', []], ['night', ['22:00', '01:00']],
]);

// Toggle: add (sorted), remove, refuse past the limit
let times = [];
times = tod.toggleTime(times, '20:00', 3);
times = tod.toggleTime(times, '08:00', 3);
assert.deepStrictEqual(times, ['08:00', '20:00']);
times = tod.toggleTime(times, '13:00', 3);
assert.deepStrictEqual(tod.toggleTime(times, '22:00', 3), ['08:00', '13:00', '20:00'], 'limit reached: unchanged');
assert.deepStrictEqual(tod.toggleTime(times, '13:00', 3), ['08:00', '20:00'], 'removing is always allowed');
// Change a custom time; a duplicate merges
assert.deepStrictEqual(tod.replaceTime(['07:30', '20:00'], '07:30', '06:45'), ['06:45', '20:00']);
assert.deepStrictEqual(tod.replaceTime(['07:30', '20:00'], '07:30', '20:00'), ['20:00']);

// Review summary: only parts with times
assert.deepStrictEqual(tod.describeTimesByPeriod(['08:00', '21:00', '07:00']).map((p) => [p.label, p.times]), [
  ['Morning', '7:00 AM and 8:00 AM'], ['Night', '9:00 PM'],
]);
assert.deepStrictEqual(tod.describeTimesByPeriod([]), []);

// Number of days: typed values
assert.strictEqual(course.parseCourseDays('21'), 21);
assert.strictEqual(course.parseCourseDays(' 7 '), 7);
for (const bad of ['', '0', '-3', '2.5', 'ten', '731', '99999']) assert.strictEqual(course.parseCourseDays(bad), null, bad);
assert.strictEqual(course.parseCourseDays(String(course.MAX_COURSE_DAYS)), course.MAX_COURSE_DAYS);
// start + days -> end date (both days counted), and back
assert.strictEqual(course.endDateFor('2026-12-04', 21), '2026-12-24');
assert.strictEqual(course.courseLength('2026-12-04', course.endDateFor('2026-12-04', 21)), 21);
assert.strictEqual(course.endDateFor('2026-12-25', 10), '2027-01-03', 'across the year end');
console.log('ALL TIME-OF-DAY CHECKS PASSED');

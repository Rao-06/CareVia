// Medicine course: where a medicine is in its course, from the dates the patient entered.
const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');

const date = load('src/utils/date.ts', {});
const c = load('src/features/medicines/utils/course.ts', { '@/utils/date': date, '../types': {} });

const med = (startDate, endDate, status = 'active') => ({ startDate, endDate, status });
const today = '2026-12-05';

// Lengths count both the first and last day; end dates follow from a number of days.
assert.strictEqual(c.courseLength('2026-12-03', '2026-12-09'), 7);
assert.strictEqual(c.courseLength('2026-12-03', '2026-12-03'), 1);
assert.strictEqual(c.endDateFor('2026-12-03', 7), '2026-12-09');
assert.strictEqual(c.endDateFor('2026-12-28', 7), '2027-01-03', 'across the new year');
assert.strictEqual(c.endDateFor('2026-03-25', 10), '2026-04-03', 'across a clock change');
assert.strictEqual(c.courseLength('2026-03-25', '2026-04-03'), 10);

// In progress: "Day 3 of 7", days left.
let r = c.medicineCourse(med('2026-12-03', '2026-12-09'), today);
assert.deepStrictEqual([r.phase, r.label, r.totalDays, r.daysLeft], ['in_progress', 'Day 3 of 7', 7, 4]);
assert.strictEqual(r.detail, '4 days left · ends 9 December 2026');
r = c.medicineCourse(med('2026-12-03', today), today);
assert.deepStrictEqual([r.label, r.detail], ['Day 3 of 3', 'Last day today']);
r = c.medicineCourse(med(null, '2026-12-06'), today);
assert.deepStrictEqual([r.phase, r.label, r.detail], ['in_progress', 'Ends 6 December 2026', '1 day left · ends 6 December 2026']);

// Not started yet.
r = c.medicineCourse(med('2026-12-06', '2026-12-12'), today);
assert.deepStrictEqual([r.phase, r.label, r.detail], ['upcoming', 'Starts tomorrow', 'Starts 6 December 2026 · 7 days course']);
assert.strictEqual(c.medicineCourse(med('2026-12-10', null), today).label, 'Starts in 5 days');

// Ended but still marked as taking: said plainly, never stopped automatically.
r = c.medicineCourse(med('2026-11-20', '2026-12-04'), today);
assert.deepStrictEqual([r.phase, r.label, r.daysLeft], ['ended', 'Course ended', 0]);
assert.match(r.detail, /Mark it as stopped/);

// Ongoing and stopped.
assert.deepStrictEqual(Object.values(c.medicineCourse(med('2026-11-01', null), today)).slice(0, 3), ['ongoing', 'Ongoing', 'Since 1 November 2026 · no end date']);
assert.strictEqual(c.medicineCourse(med(null, null), today).detail, 'No end date');
r = c.medicineCourse(med('2026-12-03', '2026-12-09', 'stopped'), today);
assert.deepStrictEqual([r.phase, r.label, r.totalDays], ['stopped', 'Stopped', 7], 'stopped wins over dates');

console.log('ALL MEDICINE COURSE CHECKS PASSED');

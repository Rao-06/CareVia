const fs = require('fs'); const path = require('path');
const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const status = load('src/features/dashboard/logic/dose-status.ts', {});
const summary = load('src/features/dashboard/logic/daily-summary.ts', { './dose-status': status });
const sample = load('src/features/dashboard/dev/sample-dashboard-data.ts', { '@/utils/date': load('src/utils/date.ts', {}) });
const assert = require('assert');
const now = new Date(2026, 10, 28, 12, 0, 0);
const at = (min) => new Date(now.getTime() + min * 60000).toISOString();
const dose = (id, min, record) => ({ id, medicineId: id, medicineName: id, strength: null, doseAmount: null, instructions: null, dueWindowMinutes: 60, scheduledAt: at(min), record: record ? { action: record, recordedAt: at(min) } : null });
// status rule
assert.strictEqual(status.getDoseStatus(dose('a', 1), now), 'upcoming');
assert.strictEqual(status.getDoseStatus(dose('b', 0), now), 'due');
assert.strictEqual(status.getDoseStatus(dose('c', -59), now), 'due');
assert.strictEqual(status.getDoseStatus(dose('d', -60), now), 'missed');
assert.strictEqual(status.getDoseStatus(dose('e', -300, 'taken'), now), 'taken');
assert.strictEqual(status.getDoseStatus(dose('f', 120, 'taken'), now), 'taken'); // record wins
assert.strictEqual(status.getDoseStatus(dose('g', -500, 'skipped'), now), 'skipped');
// summary
const s = summary.summariseDay([dose('u2', 300), dose('t', -300, 'taken'), dose('m', -180), dose('sk', -120, 'skipped'), dose('due', -15), dose('u1', 120)], now);
assert.deepStrictEqual([s.total, s.taken, s.skipped, s.missed, s.due, s.upcoming], [6, 1, 1, 1, 1, 2]);
assert.strictEqual(s.taken + s.skipped + s.missed + s.due + s.upcoming, s.total);
assert.strictEqual(s.progress, 1 / 6);
assert.strictEqual(s.nextDose.dose.id, 'due');
assert.deepStrictEqual(s.schedule.map((x) => x.dose.id), ['t', 'm', 'sk', 'due', 'u1', 'u2']);
// next = earliest upcoming when nothing due
assert.strictEqual(summary.summariseDay([dose('u2', 300), dose('u1', 120), dose('m', -180)], now).nextDose.dose.id, 'u1');
// empty day
const e = summary.summariseDay([], now);
assert.deepStrictEqual([e.total, e.progress, e.nextDose], [0, 0, null]);
// all upcoming: nothing counted missed or done
const f = summary.summariseDay([dose('x', 10), dose('y', 20)], now);
assert.deepStrictEqual([f.missed, f.taken, f.progress, f.upcoming], [0, 0, 0, 2]);
// sample data at noon shows every status, and stays within today near midnight
const ss = summary.summariseDay(sample.buildSampleDoses(now), now);
assert.deepStrictEqual([ss.total, ss.taken, ss.skipped, ss.missed, ss.due, ss.upcoming], [6, 1, 1, 1, 1, 2]);
const late = new Date(2026, 10, 28, 23, 30);
assert.ok(sample.buildSampleDoses(late).every((d) => new Date(d.scheduledAt).getDate() === 28));
console.log('ALL DASHBOARD LOGIC CHECKS PASSED');

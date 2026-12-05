// Module 12: reports made on the phone from the patient's own records.
const assert = require('assert');
const { createLoader, instantTimers } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs: { 'expo-image-picker': {}, 'expo-secure-store': {} } });
const root = process.cwd();
instantTimers();

const B = load(resolve('@/features/reports/logic/build-report', root));
const S = load(resolve('@/features/reports/logic/sample-data', root));

const iso = (y, mo, d, h = 0, mi = 0) => new Date(y, mo, d, h, mi).toISOString();
const NOW = new Date(2026, 11, 16, 12, 0); // Wed 16 Dec 2026, 12:00
const med = (id, extra = {}) => ({ id, name: 'Med ' + id, strength: '5 mg', doseAmount: '1 tablet', instructions: null, status: 'active', activeSince: iso(2026, 10, 1), prescriptionId: null, ...extra });
const sched = (id, medicineId, times) => ({
  id, medicineId, type: 'fixed', times, frequency: { kind: 'daily' }, startDate: '2026-11-01', endDate: null, dueWindowMinutes: 60, activeFrom: iso(2026, 10, 1),
});
const me = { role: 'patient', userId: 'p1', name: 'Ayesha' };
const helper = { role: 'caregiver', userId: 'c1', name: 'Ali' };
const rec = (sid, mid, day, time, action, by = me, at = null) => ({
  doseId: `${sid}@2026-12-${String(day).padStart(2, '0')}T${time}`, medicineId: mid, scheduleId: sid, medicineName: 'Med ' + mid, strength: '5 mg', doseAmount: '1 tablet',
  scheduledAt: iso(2026, 11, day, Number(time.slice(0, 2)), Number(time.slice(3))), action,
  recordedAt: at ?? iso(2026, 11, day, Number(time.slice(0, 2)), Number(time.slice(3)) + 5), recordedBy: by,
});

const A = med('A', { prescriptionId: 'rx1' });
const Bm = med('B', { name: 'Med B' });
const schedules = [sched('sA', 'A', ['08:00', '20:00']), sched('sB', 'B', ['09:00'])];
const log = [
  rec('sA', 'A', 1, '08:00', 'taken'),
  rec('sA', 'A', 1, '20:00', 'skipped'),
  rec('sB', 'B', 1, '09:00', 'taken', helper),
  rec('sA', 'A', 2, '08:00', 'taken', me, iso(2026, 11, 2, 11, 0)), // late
  rec('sA', 'A', 20, '08:00', 'taken'), // never shown: outside every range below
  rec('sA', 'A', 30, '08:00', 'taken'),
];
const rx = (id, issuedDate, createdAt, doctorName, extra = {}) => ({ id, userId: 'p1', imageUri: '/x', doctorName, issuedDate, notes: null, extraction: null, createdAt, updatedAt: createdAt, ...extra });
const prescriptions = [
  rx('rx1', '2026-12-01', iso(2026, 11, 3), 'Dr. Ahmed', { notes: 'Follow-up in 2 weeks', extraction: { candidates: [{}, {}] } }),
  rx('rx2', null, iso(2026, 11, 5, 10), null), // no date written: the day it was added counts
  rx('rx3', '2026-11-20', iso(2026, 10, 20), 'Old clinic'), // outside
];
const base = { now: NOW, patientName: 'Ayesha Khan', ownUserId: 'p1', schedules, medicines: [A, Bm], log, prescriptions };
const range = { from: '2026-12-01', to: '2026-12-02' };

// Types listed as in the brief
assert.deepStrictEqual(B.REPORT_TYPES.map((t) => t.label).sort(), [
  'Medication Activity Report', 'Medication Adherence Report', 'Prescription Records Report', 'Selected Date Range Report', 'Taken / Skipped / Missed Summary',
]);

// Summary: only 1–2 December (6 planned doses: 3 recorded, 3 missed)
let r = B.buildReport({ ...base, type: 'summary', range });
assert.strictEqual(r.title, 'Taken / Skipped / Missed Summary');
assert.strictEqual(r.days, 2);
const totals = Object.fromEntries(r.sections[0].rows.map((x) => [x.label, x.value]));
assert.deepStrictEqual(totals, {
  'Planned doses counted': '6',
  'Marked as taken': '3 (50%)',
  Skipped: '1',
  'Missed (nothing marked in time)': '2',
});
assert.strictEqual(r.sections[1].heading, 'By medicine');
assert.deepStrictEqual(r.sections[1].rows.map((x) => x.label), ['Med A 5 mg', 'Med B 5 mg']);
assert.ok(r.sections[1].rows[0].value.startsWith('2 of 4 marked as taken (50%)'));
assert.strictEqual(r.sample, false);

// Adherence adds a per-day line
r = B.buildReport({ ...base, type: 'adherence', range });
assert.deepStrictEqual(r.sections.map((s) => s.heading), ['Totals', 'By medicine', 'By day']);
assert.deepStrictEqual(r.sections[2].rows.map((x) => x.value), ['2 of 3 marked as taken', '1 of 3 marked as taken']);

// Activity: one section per day, oldest first, doses by time, who marked, late entries flagged
r = B.buildReport({ ...base, type: 'activity', range });
assert.deepStrictEqual(r.sections.map((s) => s.heading), ['Tuesday, 1 December', 'Wednesday, 2 December']);
assert.deepStrictEqual(r.sections[0].rows.map((x) => x.label), ['8:00 AM · Med A 5 mg', '9:00 AM · Med B 5 mg', '8:00 PM · Med A 5 mg']);
assert.match(r.sections[0].rows[0].value, /^Marked as taken by you/);
assert.match(r.sections[0].rows[1].value, /by Ali \(caregiver\)/);
assert.match(r.sections[1].rows[0].value, /\(marked late\)$/);
assert.strictEqual(r.sections[1].rows[1].value, 'Missed: nothing marked in time');
// Nothing outside the chosen dates
assert.ok(!JSON.stringify(r).includes('2026-12-20') && !/20 December|30 December/.test(B.reportToText(r)));

// Prescriptions: dated in range (or added in range when no date is written)
r = B.buildReport({ ...base, type: 'prescriptions', range: { from: '2026-12-01', to: '2026-12-10' } });
assert.deepStrictEqual(r.sections[0].rows.map((x) => x.label), ['Prescription from Dr. Ahmed', 'Prescription']);
assert.match(r.sections[0].rows[0].value, /Dated 1 December 2026/);
assert.match(r.sections[0].rows[0].value, /2 medicines read from the photo/);
assert.match(r.sections[0].rows[0].value, /Added to medicines: Med A 5 mg/);
assert.match(r.sections[0].rows[0].value, /Notes: Follow-up/);
assert.match(r.sections[0].rows[1].value, /Added 5 December 2026/);
assert.ok(!r.notes.some((n) => n.includes('"Taken" means')), 'no dose wording on a prescriptions report');
assert.ok(!JSON.stringify(r).includes('/x'), 'photos are never part of a report');

// Full: everything for the dates
r = B.buildReport({ ...base, type: 'full', range });
assert.deepStrictEqual(r.sections.slice(0, 3).map((s) => s.heading), ['Totals', 'By medicine', 'Prescriptions']);
assert.strictEqual(r.sections.length, 5);

// Empty period says so plainly
r = B.buildReport({ ...base, type: 'summary', range: { from: '2026-10-01', to: '2026-10-05' } });
assert.deepStrictEqual(r.sections[0].rows, []);
assert.strictEqual(r.sections[0].empty, 'No past planned doses in this period.');

// Text for sharing
r = B.buildReport({ ...base, type: 'summary', range });
const text = B.reportToText(r);
assert.ok(text.startsWith('Carevia — Taken / Skipped / Missed Summary\nPatient: Ayesha Khan\nPeriod: 1 December 2026 to 2 December 2026 (2 days)'));
assert.ok(text.includes('• Marked as taken: 3 (50%)'));
assert.ok(text.includes('Carevia cannot confirm that a medicine was actually taken'));
assert.ok(text.includes('It is not medical advice'));
assert.ok(!/should|recommend|increase|decrease|diagnos/i.test(text), 'states records only, no advice');

// Sample data (preview only): clearly labelled, made-up names, both missed and skipped doses
const sample = S.sampleRecords(NOW, 'p1');
assert.ok(sample.medicines.every((m) => m.name.startsWith('Sample')));
r = B.buildReport({ ...base, ...sample, type: 'summary', range: { from: '2026-12-01', to: '2026-12-15' }, sample: true });
assert.strictEqual(r.sample, true);
assert.match(r.notes[0], /^SAMPLE REPORT/);
assert.ok(B.reportToText(r).includes('SAMPLE (demonstration data)'));
const st = Object.fromEntries(r.sections[0].rows.map((x) => [x.label, x.value]));
assert.ok(Number(st.Skipped) > 0 && Number(st['Missed (nothing marked in time)']) > 0);
assert.deepStrictEqual(S.sampleRecords(NOW, 'p1').log, sample.log, 'the same every time (no randomness)');

// PDF: the same content as the preview, escaped, self-contained, and marked SAMPLE when it is one.
const H = load(resolve('@/features/reports/logic/report-html', root));
assert.strictEqual(H.escapeHtml(`<b onclick="x">Tom & 'Jerry'</b>`), '&lt;b onclick=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/b&gt;');
const tricky = B.buildReport({ type: 'summary', range: { from: '2026-12-01', to: '2026-12-15' }, now: NOW, patientName: '<script>alert(1)</script>',
  ownUserId: 'p1', schedules: [], medicines: [], log: [], prescriptions: [] });
const html = H.reportToHtml(tricky);
assert.ok(!html.includes('<script>'), 'record text is never HTML');
assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
assert.ok(!/(src|href)\s*=|https?:\/\//i.test(html), 'no images, links or remote resources');
assert.ok(html.includes(B.describeReportPeriod(tricky)), 'period shown');
for (const section of tricky.sections) assert.ok(html.includes(H.escapeHtml(section.heading)), 'every section: ' + section.heading);
for (const note of tricky.notes) assert.ok(html.includes(H.escapeHtml(note)), 'every note, including "not medical advice"');
assert.ok(!html.includes('SAMPLE REPORT'), 'real reports are not marked sample');
const sampleHtml = H.reportToHtml({ ...tricky, sample: true });
assert.ok(sampleHtml.includes('SAMPLE REPORT'));
assert.ok(H.reportFileTitle({ ...tricky, sample: true }).startsWith('SAMPLE '));
assert.strictEqual(H.reportFileTitle(tricky), `Carevia ${tricky.title} 2026-12-01 to 2026-12-15`);
assert.ok(H.reportToHtml({ ...tricky, sections: [{ heading: 'X', rows: [{ label: 'L', value: 'one\ntwo' }] }] }).includes('one<br>two'));

console.log('ALL REPORT CHECKS PASSED');

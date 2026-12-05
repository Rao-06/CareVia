const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
global.setTimeout = ((orig) => (fn) => orig(fn, 0))(setTimeout);
global.__DEV__ = true;
const EMPTY = { name: '', strength: '', form: null, doseAmount: '', instructions: '', reason: '', prescribedBy: '', startDate: null, endDate: null, notes: '' };
const review = load('src/features/prescriptions/utils/candidate-review.ts', { '@/features/medicines/components/medicine-form': { EMPTY_MEDICINE_FORM: EMPTY }, '@/validation/rules': {}, '@/validation/medicine': {}, '../types': {} });
const sample = load('src/features/prescriptions/dev/sample-prescription-reader.ts', { '../types': {} }).samplePrescriptionReader;
const unavailable = load('src/features/prescriptions/services/unavailable-reader.ts', { '../types': {} }).unavailablePrescriptionReader;
const svc = load('src/features/prescriptions/services/dev-preview-prescription-service.ts', { '../types': {} }).devPreviewPrescriptionService;
const fmt = load('src/features/prescriptions/utils/format.ts', { '@/utils/date': load('src/utils/date.ts', {}), '../types': {} });

// Module 9: review summary (added, removed, still to review)
{
  const withStatuses = (...statuses) => ({ extraction: { candidates: statuses.map((status) => ({ status })) } });
  assert.deepStrictEqual(fmt.reviewSummary(withStatuses('added', 'added', 'skipped', 'pending')), { added: 2, removed: 1, toReview: 1 });
  assert.strictEqual(fmt.describeReviewSummary({ added: 2, removed: 1, toReview: 1 }), '2 added · 1 removed · 1 to review');
  assert.strictEqual(fmt.describeReviewSummary({ added: 0, removed: 0, toReview: 3 }), '3 to review');
  assert.strictEqual(fmt.reviewSummary({ extraction: null }), null);
}

(async () => {
  // Readers
  const u = await unavailable.read('file://x.jpg');
  assert.strictEqual(unavailable.available, false); assert.strictEqual(u.status, 'unavailable');
  const r = await sample.read('file://x.jpg');
  assert.strictEqual(r.status, 'ok'); assert.strictEqual(r.extraction.source, 'sample');
  assert.ok(r.extraction.candidates.every((c) => c.status === 'pending' && c.medicineId === null)); // nothing pre-added

  // Review form: prefill + flags
  const rx = { id: 'rx1', doctorName: 'Dr. Test', issuedDate: '2026-11-01' };
  const [a, b] = r.extraction.candidates;
  const fa = review.buildReviewForm(rx, a);
  assert.strictEqual(fa.values.name, 'Sample Medicine A');
  assert.strictEqual(fa.values.prescribedBy, 'Dr. Test');
  assert.strictEqual(fa.values.startDate, '2026-11-01');
  assert.deepStrictEqual(Object.keys(fa.warnings).sort(), ['doseAmount', 'instructions']); // only uncertain fields flagged
  assert.strictEqual(fa.warnings.doseAmount, review.LOW_CONFIDENCE_WARNING);
  const fb = review.buildReviewForm(rx, b);
  assert.strictEqual(fb.values.strength, ''); // unreadable -> empty, never guessed
  assert.strictEqual(fb.warnings.strength, review.UNREADABLE_WARNING);
  assert.strictEqual(review.countFlaggedFields(b), 5);
  assert.strictEqual(review.countFlaggedFields(a), 2);
  const manual = review.buildReviewForm(rx, null);
  assert.deepStrictEqual(manual.warnings, {}); assert.strictEqual(manual.values.name, ''); assert.strictEqual(manual.values.prescribedBy, 'Dr. Test');

  // Service: per-user isolation, extraction, candidate status
  const p = await svc.create('u1', { imageUri: 'file://a.jpg', doctorName: null, issuedDate: null, notes: null });
  assert.strictEqual(p.extraction, null);
  await assert.rejects(svc.setCandidateStatus('u1', p.id, 'sample-1', 'added', 'm1')); // no extraction yet
  await svc.setExtraction('u1', p.id, r.extraction);
  const p2 = await svc.setCandidateStatus('u1', p.id, 'sample-1', 'added', 'm1');
  assert.deepStrictEqual(p2.extraction.candidates.map((c) => c.status), ['added', 'pending', 'pending']);
  assert.strictEqual(p2.extraction.candidates[0].medicineId, 'm1');
  assert.strictEqual(r.extraction.candidates[0].status, 'pending'); // original not mutated
  assert.strictEqual((await svc.list('u2')).length, 0);
  await assert.rejects(svc.remove('u2', p.id));
  await svc.remove('u1', p.id);
  assert.strictEqual((await svc.list('u1')).length, 0);
  console.log('ALL PRESCRIPTION CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });

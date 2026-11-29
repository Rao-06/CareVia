const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
const rules = load('src/validation/rules.ts', {});
const date = load('src/utils/date.ts', {});
const consts = { MEDICINE_LIMITS: { name: 100, strength: 50, doseAmount: 60, instructions: 300, reason: 120, prescribedBy: 80, notes: 500 } };
const v = load('src/validation/medicine.ts', { './rules': rules, '@/utils/date': date, '@/features/medicines/constants': consts, '@/features/medicines/types': {} });
const base = { name: 'Sample', strength: '', form: 'tablet', doseAmount: '', instructions: '', reason: '', prescribedBy: '', startDate: null, endDate: null, notes: '' };
assert.deepStrictEqual(v.validateMedicineForm(base), {}); // only name + form required
assert.deepStrictEqual(Object.keys(v.validateMedicineForm({ ...base, name: ' ', form: null })).sort(), ['form', 'name']);
assert.ok(v.validateMedicineForm({ ...base, startDate: '2026-05-10', endDate: '2026-05-01' }).endDate);
assert.deepStrictEqual(v.validateMedicineForm({ ...base, startDate: '2026-05-10', endDate: '2026-05-10' }), {});
assert.ok(v.validateMedicineForm({ ...base, notes: 'x'.repeat(501) }).notes);

(async () => {
  global.setTimeout = ((orig) => (fn) => orig(fn, 0))(setTimeout);
  const svc = load('src/features/medicines/services/dev-preview-medicine-service.ts', { '../types': {} }).devPreviewMedicineService;
  const input = { name: 'Sample A', strength: '500 mg', form: 'tablet', doseAmount: null, instructions: null, reason: null, prescribedBy: null, startDate: null, endDate: null, notes: null };
  const a = await svc.create('u1', input);
  const b = await svc.create('u1', { ...input, name: 'Sample B' });
  await svc.create('u2', { ...input, name: 'Other user' });
  assert.strictEqual((await svc.list('u1')).length, 2);
  assert.strictEqual((await svc.list('u2')).length, 1); // users are isolated
  assert.strictEqual(a.status, 'active'); assert.strictEqual(a.source, 'manual');
  const upd = await svc.update('u1', a.id, { ...input, strength: '250 mg' });
  assert.strictEqual(upd.strength, '250 mg'); assert.strictEqual(upd.createdAt, a.createdAt);
  assert.strictEqual((await svc.setStatus('u1', b.id, 'stopped')).status, 'stopped');
  await svc.remove('u1', a.id);
  assert.deepStrictEqual((await svc.list('u1')).map((m) => m.name), ['Sample B']);
  await assert.rejects(svc.update('u2', b.id, input)); // cannot touch another user's medicine
  console.log('ALL MEDICINE CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });

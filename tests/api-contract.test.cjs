// Contract test: the mobile app's API services (real source files) against the
// real backend running locally on PGlite (backend/test/serve-pglite.ts).
// Only device-only modules are stubbed (expo-secure-store: in-memory map).
const assert = require('assert');

const PORT = process.argv[2] || '4100';
process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${PORT}/`;
global.__DEV__ = true;

const secure = new Map();
const stubs = {
  'expo-secure-store': {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'x',
    setItemAsync: async (k, v) => void secure.set(k, v),
    getItemAsync: async (k) => (secure.has(k) ? secure.get(k) : null),
    deleteItemAsync: async (k) => void secure.delete(k),
  },
  'expo-image-picker': {},
};
const { createLoader } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs });
const root = process.cwd();
const mod = (p) => load(resolve(p, root));

(async () => {
  const api = mod('@/services/api');
  const { authService } = mod('@/features/auth/services');
  const { AuthError } = mod('@/features/auth/types');
  const { profileService } = mod('@/features/profile/services');
  const { medicineService } = mod('@/features/medicines/services');
  const { scheduleService, doseLogService } = mod('@/features/schedules/services');
  const { prescriptionService, prescriptionReader } = mod('@/features/prescriptions/services');
  const { careService } = mod('@/features/caregivers/services');
  const { CareError } = mod('@/features/caregivers/types');

  // Backend selected everywhere because EXPO_PUBLIC_API_URL is set
  assert.strictEqual(api.isBackendConfigured(), true);
  for (const s of [authService, profileService, medicineService, scheduleService, prescriptionService, careService]) assert.strictEqual(s.mode, 'backend');
  assert.strictEqual(prescriptionReader.available, true);
  assert.strictEqual(api.resolveApiUri('/prescriptions/x/photo'), `http://127.0.0.1:${PORT}/prescriptions/x/photo`);
  assert.strictEqual(api.resolveApiUri('file:///local.jpg'), 'file:///local.jpg');

  // Auth: register, error mapping, restore, sign out
  const reg = await authService.register({ fullName: 'Ayesha Khan', email: 'ayesha@example.com', phone: '03001234567', password: 'Passw0rd!x' });
  assert.strictEqual(reg.mode, 'backend');
  assert.ok(reg.accessToken && secure.get('carevia.session-token') === reg.accessToken, 'token saved in secure store');
  assert.ok(![...secure.values()].some((v) => v.includes('Passw0rd')), 'password never stored');
  await assert.rejects(authService.register({ fullName: 'X Y', email: 'ayesha@example.com', phone: '', password: 'Passw0rd!x' }), (e) => e instanceof AuthError && e.code === 'email_in_use');
  await assert.rejects(authService.signIn({ email: 'ayesha@example.com', password: 'nope-nope' }), (e) => e instanceof AuthError && e.code === 'invalid_credentials');
  await assert.rejects(authService.requestPasswordReset('ayesha@example.com'), (e) => e instanceof AuthError && e.code === 'unavailable' && /not available yet/.test(e.message));
  api.setAccessToken(null);
  const restored = await authService.restoreSession();
  assert.strictEqual(restored.user.email, 'ayesha@example.com');
  assert.strictEqual(api.getAccessToken(), reg.accessToken);
  const patient = { userId: restored.user.id, name: restored.user.fullName, email: restored.user.email };

  // 401 triggers the sign-out handler
  let unauthorized = 0;
  api.setUnauthorizedHandler(() => unauthorized++);
  api.setAccessToken('broken');
  await assert.rejects(medicineService.list(patient.userId), (e) => e instanceof api.ApiError && e.status === 401);
  assert.strictEqual(unauthorized, 1);
  api.setAccessToken(reg.accessToken);

  // Profile
  const profile = await profileService.getProfile(restored.user);
  assert.strictEqual(profile.fullName, 'Ayesha Khan');
  const saved = await profileService.updateProfile(patient.userId, {
    fullName: profile.fullName, email: profile.email, phone: profile.phone, dateOfBirth: '1958-03-12', gender: 'female', address: 'Lahore', avatarUri: null,
    health: { bloodGroup: 'B+', allergies: 'None known', notes: '' },
  });
  assert.strictEqual(saved.health.bloodGroup, 'B+');
  assert.strictEqual(saved.gender, 'female');

  // Medicines + schedules + dose log
  const input = { name: 'Sample A', strength: '500 mg', form: 'tablet', doseAmount: '1 tablet', instructions: 'After meals', reason: null, prescribedBy: null, startDate: null, endDate: null, notes: null };
  const med = await medicineService.create(patient.userId, input);
  assert.ok(med.activeSince && med.status === 'active');
  assert.strictEqual((await medicineService.update(patient.userId, med.id, { ...input, strength: '250 mg' })).strength, '250 mg');
  assert.strictEqual((await medicineService.setStatus(patient.userId, med.id, 'stopped')).status, 'stopped');
  await medicineService.setStatus(patient.userId, med.id, 'active');
  const sched = await scheduleService.save(patient.userId, med.id, { type: 'fixed', times: ['08:00', '20:00'], frequency: { kind: 'weekdays', days: [1, 3, 5] }, startDate: '2026-11-01', endDate: null, dueWindowMinutes: 60 });
  assert.deepStrictEqual(sched.frequency, { kind: 'weekdays', days: [1, 3, 5] });
  assert.strictEqual((await scheduleService.list(patient.userId)).length, 1);
  const entry = await doseLogService.record(patient.userId, {
    doseId: `${sched.id}@2026-11-27T08:00`, medicineId: med.id, scheduleId: sched.id, medicineName: 'Sample A', strength: '250 mg', doseAmount: '1 tablet',
    scheduledAt: new Date(2026, 10, 27, 8, 0).toISOString(), action: 'taken', recordedAt: new Date().toISOString(), recordedBy: { role: 'patient', userId: patient.userId, name: 'Ayesha Khan' },
  });
  assert.strictEqual(entry.recordedBy.role, 'patient');
  assert.strictEqual((await doseLogService.list(patient.userId)).length, 1);
  await doseLogService.clear(patient.userId, entry.doseId);
  assert.strictEqual((await doseLogService.list(patient.userId)).length, 0);
  assert.strictEqual((await prescriptionService.list(patient.userId)).length, 0);

  // Caregivers: invite as patient, accept as caregiver, server-side rules as CareError
  const link = await careService.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: 'Friend', permissions: { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false } });
  assert.strictEqual(link.status, 'pending');
  await assert.rejects(careService.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: link.permissions }), (e) => e instanceof CareError && /already invited/.test(e.message));
  await authService.signOut(reg);
  assert.strictEqual(secure.size, 0, 'sign-out clears the secure store');
  assert.strictEqual(await authService.restoreSession(), null);

  const ali = await authService.register({ fullName: 'Ali Khan', email: 'ali@example.com', phone: '', password: 'Passw0rd!y' });
  const helper = { userId: ali.user.id, name: ali.user.fullName, email: ali.user.email };
  const preview = await careService.previewInvite(helper, link.inviteCode.toLowerCase());
  assert.strictEqual(preview.patientName, 'Ayesha Khan');
  await careService.acceptInvite(helper, link.inviteCode);
  const view = await careService.getPatientView(helper, link.id, new Date());
  assert.strictEqual(view.medicines.length, 1);
  assert.strictEqual(view.health, null);
  assert.ok(Array.isArray(view.todayDoses));
  await assert.rejects(careService.listEvents(helper, link.id), (e) => e instanceof CareError);
  assert.strictEqual((await careService.listForCaregiver(helper)).length, 1);
  await careService.leave(helper, link.id);
  await assert.rejects(careService.getPatientView(helper, link.id, new Date()), (e) => e instanceof CareError && /no longer have access/.test(e.message));

  // Reader: server without an AI key reports "unavailable" honestly (no photo upload in Node, so use a fake id)
  const r = await prescriptionReader.read({ id: '00000000-0000-4000-8000-000000000000', imageUri: '/x' });
  assert.strictEqual(r.status, 'failed', 'unknown prescription → failed, not a crash');

  console.log('ALL APP↔SERVER CONTRACT CHECKS PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

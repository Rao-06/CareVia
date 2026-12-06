// Tests the development-preview care service (the stand-in for the care server's access rules).
const assert = require('assert');

const { createLoader, instantTimers } = require('./helpers/load-ts.cjs');
const { load, resolve } = createLoader({ stubs: { 'expo-image-picker': {}, 'expo-secure-store': {} } });
const root = process.cwd();
instantTimers();

const care = load(resolve('@/features/caregivers/services/dev-preview-care-service', root)).devPreviewCareService;
const { medicineService } = load(resolve('@/features/medicines/services', root));
const { scheduleService, doseLogService } = load(resolve('@/features/schedules/services', root));
const { profileService } = load(resolve('@/features/profile/services', root));
const { CareError } = load(resolve('@/features/caregivers/types', root));
const { DEFAULT_CARE_PERMISSIONS } = load(resolve('@/features/caregivers/constants', root));

const patient = { userId: 'p1', name: 'Ayesha Khan', email: 'ayesha@example.com' };
const helper = { userId: 'c1', name: 'Ali Khan', email: 'ali@example.com' };
const stranger = { userId: 'x1', name: 'Someone', email: 'someone@example.com' };
const rejectsCare = (p, re) => assert.rejects(p, (e) => e instanceof CareError && (!re || re.test(e.message)));

(async () => {
  // Patient data
  await profileService.getProfile({ id: 'p1', fullName: 'Ayesha Khan', email: patient.email, phone: '' });
  const p = await profileService.getProfile({ id: 'p1', fullName: 'Ayesha Khan', email: patient.email, phone: '' });
  await profileService.updateProfile('p1', { ...p, health: { bloodGroup: 'O+', allergies: 'Penicillin', notes: '' } });
  const medInput = { name: 'Sample A', strength: '5 mg', form: 'tablet', doseAmount: '1 tablet', instructions: null, reason: null, prescribedBy: null, startDate: null, endDate: null, notes: null };
  const medA = await medicineService.create('p1', medInput);
  const now = new Date();
  const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const past = new Date(now.getTime() - 10 * 60000); // due (10 min ago)
  const future = new Date(now.getTime() + 60 * 60000); // upcoming
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const sched = await scheduleService.save('p1', medA.id, { type: 'fixed', times: [hhmm(past), hhmm(future)].sort(), frequency: { kind: 'daily' }, startDate: today, endDate: null, dueWindowMinutes: 60 });
  // make the 'due' dose count (schedule activeFrom is "now", so backdate it like an older schedule)
  sched.activeFrom = new Date(now.getTime() - 86400000).toISOString();
  medA.activeSince = sched.activeFrom; // and the medicine, as if added yesterday
  const sameDay = past.getDate() === now.getDate() && future.getDate() === now.getDate();

  // Invitations
  await rejectsCare(care.createInvite(patient, { caregiverName: 'Me', caregiverEmail: 'AYESHA@example.com ', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS }), /yourself/);
  const link = await care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'Ali@Example.com', relationship: 'Family member', permissions: DEFAULT_CARE_PERMISSIONS });
  assert.strictEqual(link.status, 'pending');
  assert.match(link.inviteCode, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.strictEqual(link.caregiverEmail, 'ali@example.com');
  assert.deepStrictEqual(link.permissions, { viewMedicines: true, viewTodayDoses: true, recordDoses: false, viewHealthInfo: false });
  await rejectsCare(care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS }), /already invited/);
  // pending gives no access
  await rejectsCare(care.getPatientView(helper, link.id, now), /no longer have access/);
  // wrong account / own invite / bad code
  await rejectsCare(care.previewInvite(stranger, link.inviteCode), /different email/);
  await rejectsCare(care.previewInvite(patient, link.inviteCode), /own invitation/);
  await rejectsCare(care.previewInvite(helper, 'ZZZZZZ'), /not valid/);
  // code is forgiving about spaces / case
  const code = link.inviteCode;
  const pv = await care.previewInvite(helper, `${code.slice(0, 3).toLowerCase()} ${code.slice(3)}`);
  assert.strictEqual(pv.patientName, 'Ayesha Khan');
  const accepted = await care.acceptInvite(helper, code);
  assert.strictEqual(accepted.status, 'active');
  assert.strictEqual(accepted.inviteCode, null);
  await rejectsCare(care.acceptInvite(helper, code), /not valid/); // one use only
  assert.strictEqual((await care.listForCaregiver(helper)).length, 1);
  assert.strictEqual((await care.listForCaregiver(stranger)).length, 0);

  // Only shared data is returned
  let view = await care.getPatientView(helper, link.id, now);
  assert.strictEqual(view.medicines.length, 1);
  assert.ok(Array.isArray(view.todayDoses));
  assert.strictEqual(view.health, null); // not allowed -> never sent
  await rejectsCare(care.getPatientView(stranger, link.id, now));
  await rejectsCare(care.updatePermissions(helper, link.id, DEFAULT_CARE_PERMISSIONS)); // caregiver cannot change own access
  await rejectsCare(care.listEvents(helper, link.id));

  // Module 10: the patient can correct the name and relationship; nobody else can, and the email stays.
  await rejectsCare(care.updateDetails(helper, link.id, { caregiverName: 'Boss', relationship: null }));
  await rejectsCare(care.updateDetails(stranger, link.id, { caregiverName: 'Xavier', relationship: null }));
  const eventsBefore = (await care.listEvents(patient, link.id)).length;
  const renamed = await care.updateDetails(patient, link.id, { caregiverName: '  Ali Raza ', relationship: 'Friend' });
  assert.deepStrictEqual([renamed.caregiverName, renamed.relationship, renamed.caregiverEmail, renamed.status], ['Ali Raza', 'Friend', 'ali@example.com', 'active']);
  assert.deepStrictEqual(renamed.permissions, link.permissions, 'permissions untouched');
  assert.strictEqual((await care.listEvents(patient, link.id)).length, eventsBefore, 'not an access change, so not in the access history');
  await rejectsCare(care.updateDetails(patient, link.id, { caregiverName: 'A', relationship: null }));

  // Recording requires permission
  if (sameDay) {
    const dueDose = view.todayDoses.find((d) => new Date(d.scheduledAt).getTime() <= now.getTime());
    const upcomingDose = view.todayDoses.find((d) => new Date(d.scheduledAt).getTime() > now.getTime());
    assert.ok(dueDose && upcomingDose, 'expected one due and one upcoming dose');
    await rejectsCare(care.recordDose(helper, link.id, dueDose.id, 'taken', now), /not allowed/);
    await care.updatePermissions(patient, link.id, { viewMedicines: false, viewTodayDoses: true, recordDoses: true, viewHealthInfo: true });
    view = await care.getPatientView(helper, link.id, now);
    assert.strictEqual(view.medicines, null);
    assert.deepStrictEqual(view.health, { bloodGroup: 'O+', allergies: 'Penicillin', notes: '' });
    await rejectsCare(care.recordDose(helper, link.id, upcomingDose.id, 'taken', now), /due or missed/);
    await care.recordDose(helper, link.id, dueDose.id, 'taken', now);
    const logged = (await doseLogService.list('p1')).find((e) => e.doseId === dueDose.id);
    assert.deepStrictEqual(logged.recordedBy, { role: 'caregiver', userId: 'c1', name: 'Ali Raza' }, 'records use the name the patient gave them');
    await rejectsCare(care.recordDose(helper, link.id, dueDose.id, 'skipped', now), /already been marked/);
    // caregiver cannot undo a patient's own record
    await doseLogService.record('p1', { ...logged, recordedBy: { role: 'patient', userId: 'p1', name: 'Ayesha' } });
    await rejectsCare(care.undoDose(helper, link.id, dueDose.id, now), /only undo doses that you marked/);
    await doseLogService.record('p1', logged);
    await care.undoDose(helper, link.id, dueDose.id, now);
    assert.strictEqual((await doseLogService.list('p1')).length, 0);
  } else {
    console.log('(dose-recording checks skipped: too close to midnight)');
  }

  // History records everything, newest first
  const history = await care.listEvents(patient, link.id);
  assert.ok(history.length >= (sameDay ? 3 : 2));
  assert.ok(history.some((e) => e.type === 'invited') && history.some((e) => e.type === 'accepted'));
  for (let i = 1; i < history.length; i++) assert.ok(history[i - 1].at >= history[i].at);

  // Revoking cuts access immediately
  const revoked = await care.revoke(patient, link.id);
  assert.strictEqual(revoked.status, 'revoked');
  await rejectsCare(care.getPatientView(helper, link.id, now), /no longer have access/);
  assert.strictEqual((await care.listForCaregiver(helper)).length, 0);
  await rejectsCare(care.updatePermissions(patient, link.id, DEFAULT_CARE_PERMISSIONS), /no longer has access/);
  await rejectsCare(care.updateDetails(patient, link.id, { caregiverName: 'Ali', relationship: null }), /no longer has access/);
  // can be re-invited after revoke
  const again = await care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS });
  // decline
  await care.declineInvite(helper, again.inviteCode);
  assert.strictEqual((await care.listForPatient(patient)).find((l) => l.id === again.id).status, 'declined');
  // cancel pending
  const third = await care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS });
  const cancelled = await care.revoke(patient, third.id);
  assert.strictEqual(cancelled.status, 'cancelled');
  await rejectsCare(care.previewInvite(helper, third.inviteCode), /not valid/);
  // leave
  const fourth = await care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS });
  await care.acceptInvite(helper, fourth.inviteCode);
  // Stopping needs the patient's approval: access stays until they decide.
  const asked = await care.leave(helper, fourth.id);
  assert.strictEqual(asked.status, 'active');
  assert.ok(asked.leaveRequestedAt, 'the request is recorded');
  assert.ok(await care.getPatientView(helper, fourth.id, now), 'still sees what is shared while waiting');
  assert.strictEqual((await care.cancelLeave(helper, fourth.id)).leaveRequestedAt, null, 'the caregiver can withdraw');
  await care.leave(helper, fourth.id);
  const kept = await care.declineLeave(patient, fourth.id);
  assert.deepStrictEqual([kept.status, kept.leaveRequestedAt], ['active', null], 'the patient can ask them to keep helping');
  await rejectsCare(care.approveLeave(patient, fourth.id), /no request/);
  await care.leave(helper, fourth.id);
  assert.strictEqual((await care.approveLeave(patient, fourth.id)).status, 'left');
  await rejectsCare(care.getPatientView(helper, fourth.id, now));
  // expiry
  const fifth = await care.createInvite(patient, { caregiverName: 'Ali', caregiverEmail: 'ali@example.com', relationship: null, permissions: DEFAULT_CARE_PERMISSIONS });
  const realNow = Date.now;
  Date.now = () => realNow() + 8 * 86400000;
  const RealDate = Date;
  global.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [RealDate.now() + 8 * 86400000]));
    }
    static now() {
      return RealDate.now() + 8 * 86400000;
    }
  };
  await rejectsCare(care.previewInvite(helper, fifth.inviteCode), /expired|not valid/);
  global.Date = RealDate;
  Date.now = realNow;
  assert.strictEqual((await care.listForPatient(patient)).find((l) => l.id === fifth.id).status, 'expired');
  console.log('ALL CAREGIVER ACCESS CHECKS PASSED');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

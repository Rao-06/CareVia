// Module 7: Premium demo call reminder (simulated, in the app only).
const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
const call = load('src/features/call-reminder/logic/call-reminder.ts', { '@/types/dose': {} });

// Clearly a demo, never a real call
assert.strictEqual(call.CALL_CHANNEL.isRealCall, false);
assert.ok(/demo|simulated/i.test(call.CALL_CHANNEL.label));

// Only first dose reminders marked as calls open the call screen
const at = new Date(2026, 11, 4, 20, 0).toISOString();
assert.deepStrictEqual(call.callFromNotificationData({ url: '/', kind: 'dose', call: true, doseTime: at }), { doseTime: at });
for (const bad of [
  null, undefined, 'x', {},
  { kind: 'dose', call: false, doseTime: at },
  { kind: 'follow-up', call: true, doseTime: at },
  { kind: 'test', call: true, doseTime: at },
  { kind: 'dose', call: 'true', doseTime: at },
  { kind: 'dose', call: true, doseTime: 'not a date' },
  { kind: 'dose', call: true },
]) assert.strictEqual(call.callFromNotificationData(bad), null, JSON.stringify(bad));

// Script: the patient's own details only; names hidden while ringing unless allowed
const pending = [
  { medicineName: 'Alpha', strength: '5 mg', doseAmount: '1 tablet', instructions: 'After meals' },
  { medicineName: 'Beta', strength: null, doseAmount: null, instructions: null },
];
let s = call.callScript({ time: '8:00 PM', pending, showMedicineNames: false });
assert.strictEqual(s.ringing, 'Time for your 8:00 PM medicines');
assert.ok(!s.ringing.includes('Alpha'));
assert.deepStrictEqual(s.medicines, ['Alpha (5 mg, 1 tablet), After meals', 'Beta']);
assert.ok(s.greeting.includes('8:00 PM'));
assert.ok(/mark it as taken in Carevia/.test(s.closing), 'the patient marks the dose; the call does not');
s = call.callScript({ time: '8:00 PM', pending: pending.slice(0, 1), showMedicineNames: true });
assert.strictEqual(s.ringing, 'Time for your 8:00 PM medicine: Alpha');
// Already marked: nothing to take
s = call.callScript({ time: '8:00 PM', pending: [], showMedicineNames: true });
assert.deepStrictEqual(s.medicines, []);
assert.ok(s.greeting.includes('already marked'));
// "Try a demo call" with nothing planned
s = call.callScript({ time: null, pending: [], showMedicineNames: false });
assert.ok(s.greeting.includes('Nothing is due'));
// No advice words
const all = JSON.stringify(call.callScript({ time: '8:00 PM', pending, showMedicineNames: true }));
assert.ok(!/increase|decrease|double|should take more|diagnos/i.test(all));

assert.deepStrictEqual([0, 7, 59.9, 83, 600].map(call.formatCallDuration), ['0:00', '0:07', '0:59', '1:23', '10:00']);
// Module 15: the call screen opens once per reminder, and a request that never showed a screen cannot block calls for good.
const pushes = [];
const opener = load('src/features/call-reminder/logic/open-call-screen.ts', { 'expo-router': { router: { push: (r) => pushes.push(r) } } });
opener.openCallScreen(at, 1000);
opener.openCallScreen(at, 1500); // the same reminder tapped straight after it arrived
assert.strictEqual(pushes.length, 1, 'not opened twice');
assert.deepStrictEqual(pushes[0], { pathname: '/call-reminder', params: { at } });
opener.setCallScreenShowing(true);
opener.openCallScreen(at, 1000 + opener.PENDING_MS + 10);
assert.strictEqual(pushes.length, 1, 'not opened while showing');
opener.setCallScreenShowing(false);
opener.openCallScreen(null, 9000);
assert.deepStrictEqual(pushes[1], { pathname: '/call-reminder', params: {} }, 'opens again once closed');
opener.openCallScreen(at, 9000 + opener.PENDING_MS); // the screen never appeared (navigation not ready)
assert.strictEqual(pushes.length, 3, 'a stuck request expires');
console.log('ALL CALL REMINDER CHECKS PASSED');

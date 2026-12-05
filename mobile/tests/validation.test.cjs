const { loadWithDeps: load } = require('./helpers/load-ts.cjs');
const assert = require('assert');
const rules = load('src/validation/rules.ts', {});
const auth = load('src/validation/auth.ts', { './rules': rules });
const date = load('src/utils/date.ts', {});
const profile = load('src/validation/profile.ts', { './rules': rules, '@/utils/date': date, '@/features/profile/constants': { PROFILE_LIMITS: { address: 200, allergies: 300, notes: 500 } }, '@/features/profile/types': {} });

assert.strictEqual(rules.validateEmail('ayesha@example.com'), null);
assert.ok(rules.validateEmail('ayesha@example'));
assert.ok(rules.validateEmail(''));
for (const p of ['0300 1234567', '+92 300 1234567', '(021) 3456-7890']) assert.strictEqual(rules.validatePhone(p), null, p);
for (const p of ['12345', '0300-abc-4567', '']) assert.ok(rules.validatePhone(p), p);
assert.strictEqual(rules.validateFullName("Ayesha O'Neil-Khan"), null);
assert.ok(rules.validateFullName('A'));
assert.ok(rules.validateFullName('R2D2'));
assert.ok(rules.validateNewPassword('password'));
assert.ok(rules.validateNewPassword('Passw0r'));
assert.strictEqual(rules.validateNewPassword('Passw0rd'), null);

const reg = { fullName: 'Ayesha Khan', email: 'a@b.co', phone: '03001234567', password: 'Passw0rd', confirmPassword: 'Passw0rd' };
assert.deepStrictEqual(auth.validateRegisterForm(reg), {});
assert.ok(auth.validateRegisterForm({ ...reg, confirmPassword: 'Passw0rx' }).confirmPassword);
assert.deepStrictEqual(Object.keys(auth.validateRegisterForm({ fullName: '', email: '', phone: '', password: '', confirmPassword: '' })).sort(), ['confirmPassword', 'email', 'fullName', 'password', 'phone']);
assert.deepStrictEqual(auth.validateLoginForm({ email: 'a@b.co', password: 'x' }), {}); // no strength check at login
assert.ok(auth.validateForgotPasswordForm({ email: 'nope' }).email);
// Reset step 2: 6-digit code, new password rules, both passwords the same
assert.deepStrictEqual(auth.validateResetPasswordForm({ code: ' 123456 ', password: 'Passw0rd!x', confirmPassword: 'Passw0rd!x' }), {});
let reset = auth.validateResetPasswordForm({ code: '12345', password: 'short', confirmPassword: 'other' });
assert.ok(reset.code && reset.password && reset.confirmPassword);
assert.ok(auth.validateResetPasswordForm({ code: '', password: 'Passw0rd!x', confirmPassword: 'Passw0rd!x' }).code);

const today = new Date(2026, 10, 28);
assert.strictEqual(profile.validateDateOfBirth('1958-03-12', today), null);
assert.ok(profile.validateDateOfBirth(null, today));
assert.ok(profile.validateDateOfBirth('2027-01-01', today));
assert.ok(profile.validateDateOfBirth('1890-01-01', today));
assert.ok(profile.validateDateOfBirth('2001-02-30', today));
assert.strictEqual(date.formatLongDate('1958-03-12'), '12 March 1958');
assert.strictEqual(date.toIsoDate(date.fromIsoDate('2000-01-31')), '2000-01-31');
assert.strictEqual(date.formatTime(new Date(2026, 0, 1, 0, 5)), '12:05 AM');
assert.strictEqual(date.formatTime(new Date(2026, 0, 1, 13, 30)), '1:30 PM');
console.log('ALL VALIDATION CHECKS PASSED');

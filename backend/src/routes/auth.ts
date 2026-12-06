import { randomUUID } from 'node:crypto';

import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';

import type { Config } from '../config.js';
import type { Db, Queryable } from '../db.js';
import { isValidTimeZone } from '../domain/zoned-time.js';
import { brandedEmail, sendInBackground, type Mailer } from '../email.js';
import { ACCOUNT_TYPE_SQL, currentUser, requireAuth, signToken, type AccountType } from '../http/auth.js';
import { ApiError, conflict } from '../http/errors.js';
import { createLimiter, rateLimit } from '../http/rate-limit.js';
import { hashCode, MAX_CODE_ATTEMPTS, newCode, sameHash, sixDigitCode, withTables } from '../http/one-time-code.js';
import { codeBody, email, loginBody, password, registerBody } from '../http/schemas.js';
import { DELETE_GRACE_DAYS, deletionGraceReady, endPremium } from '../account-deletion.js';
import { notifyPasswordChanged } from '../password-undo.js';
import { activateInvite, findPendingInvite } from './care.js';

const BCRYPT_ROUNDS = 12;
/** Compared against when the email is unknown, so both cases take the same time. */
const DUMMY_HASH = bcrypt.hashSync('carevia-timing-equaliser', BCRYPT_ROUNDS);

const toUser = (r: { id: string; full_name: string; email: string; phone: string; account_type: AccountType }) => ({
  id: r.id,
  fullName: r.full_name,
  email: r.email,
  phone: r.phone,
  accountType: r.account_type,
});

const zoneOrUtc = (tz: string | undefined) => (tz && isValidTimeZone(tz) ? tz : 'UTC');

/** How long an emailed reset code works, and how many wrong tries it allows. */
export const RESET_CODE_MINUTES = 15;
export const RESET_MAX_ATTEMPTS = MAX_CODE_ATTEMPTS;
/** How long an email verification code works. */
export const VERIFY_CODE_MINUTES = 15;

const resetRequestBody = z.object({ email });
const resetConfirmBody = z.object({ email, code: sixDigitCode, newPassword: password });
const verifyBody = z.object({ email, code: sixDigitCode });
const verifyMineBody = z.object({ code: sixDigitCode });
const deleteAccountBody = z.object({ password: z.string().min(1).max(128) });
const caregiverRegisterBody = registerBody.omit({ email: true, accountType: true }).extend({ code: z.string().max(20) });

const hashResetCode = hashCode;
/** The reset tables come from db/08-email.sql: say so clearly when it hasn't been run. */
const withEmailTables = <T>(run: () => Promise<T>) => withTables('08-email.sql', 'Password reset', run);
/** The verification table comes from db/09-email-verification.sql. */
const withVerifyTables = <T>(run: () => Promise<T>) => withTables('09-email-verification.sql', 'Email verification', run);

/** Stores a new verification code for the user (only the newest one works) and returns it. */
async function storeVerificationCode(db: Queryable, userId: string): Promise<string> {
  const code = newCode();
  const id = randomUUID();
  await db.query(`UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId]);
  await db.query(
    `INSERT INTO email_verifications (id, user_id, code_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [id, userId, hashCode(id, code), VERIFY_CODE_MINUTES],
  );
  return code;
}

/**
 * Checks a verification code. On success the code is used up and the email
 * is marked verified; a wrong code counts as a try (at most 5).
 */
async function confirmVerificationCode(db: Db, userId: string, code: string): Promise<void> {
  const invalid = () => new ApiError(400, 'invalid_verification_code', 'This code is not correct or has expired. Please ask for a new code.');
  const { rows } = await withVerifyTables(() =>
    db.query<{ id: string; code_hash: string; attempts: number }>(
      `SELECT id, code_hash, attempts FROM email_verifications
        WHERE user_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
      [userId],
    ),
  );
  const row = rows[0];
  if (!row) throw invalid();
  if (row.attempts >= MAX_CODE_ATTEMPTS) {
    throw new ApiError(400, 'verification_code_locked', 'Too many wrong tries. Please ask for a new code.');
  }
  if (!sameHash(row.code_hash, hashCode(row.id, code))) {
    await db.query(`UPDATE email_verifications SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
    throw invalid();
  }
  await db.transaction(async (tx) => {
    await tx.query(`UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId]);
    await tx.query(`UPDATE profiles SET email_verified = true, updated_at = now() WHERE user_id = $1`, [userId]);
  });
}

/**
 * Accounts and sessions.
 * POST /auth/register (emails a verification code), POST /auth/verify-email,
 * POST /auth/verify-email/resend, POST /auth/login, GET /auth/me, POST /auth/logout,
 * POST /auth/email-verification (+ /confirm) for signed-in accounts,
 * POST /auth/password-reset (emails a code), POST /auth/password-reset/confirm.
 */
export function authRoutes(config: Config, db: Db, mailer: Mailer): Router {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
  // Password reset has its own allowance, so trying codes doesn't block signing in (and the other way round).
  const resetLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
  // At most 3 codes an hour for one address, so nobody can flood someone's inbox.
  const resetEmailLimiter = createLimiter({
    windowMs: 60 * 60_000,
    max: 3,
    message: 'Several codes were already sent to this email. Please check your inbox and spam folder, or try again in an hour.',
  });

  // Deleting an account (password tries) has its own allowance.
  const deleteLimiter = rateLimit({ windowMs: 15 * 60_000, max: 10 });
  // Email verification has its own allowance too.
  const verifyLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
  // At most 3 verification codes an hour for one address.
  const verifyEmailLimiter = createLimiter({
    windowMs: 60 * 60_000,
    max: 3,
    message: 'Several codes were already sent to this email. Please check your inbox and spam folder, or try again in an hour.',
  });

  function emailVerificationCode(to: string, fullName: string, code: string) {
    const content = brandedEmail({
      heading: 'Confirm your email address',
      paragraphs: [
        `Hello ${fullName},`,
        `Enter this code in the Carevia app to confirm that this email address is yours. It works once and expires in ${VERIFY_CODE_MINUTES} minutes.`,
        'If you didn’t create a Carevia account, ignore this email.',
      ],
      highlight: { label: 'Your verification code', value: code },
    });
    sendInBackground(mailer, { to, subject: `${code} is your Carevia verification code`, ...content }, 'Email verification');
  }

  function sendWelcome(to: string, fullName: string) {
    const welcome = brandedEmail({
      heading: `Welcome to Carevia, ${fullName}`,
      paragraphs: [
        'Your account is ready. Add your medicines, set the times you take them, and Carevia will remind you and keep a record of every dose.',
        'You can also invite a family member or carer to help, and make reports of your records for your doctor.',
      ],
    });
    sendInBackground(mailer, { to, subject: 'Welcome to Carevia', ...welcome }, 'Welcome');
  }

  /** Emails a new code (limited per address). Returns false when the limit was reached. */
  async function sendVerificationCode(user: { id: string; email: string; full_name: string }): Promise<boolean> {
    try {
      verifyEmailLimiter.hit(user.email.toLowerCase());
    } catch {
      return false;
    }
    const code = await withVerifyTables(() => db.transaction((tx) => storeVerificationCode(tx, user.id)));
    emailVerificationCode(user.email, user.full_name, code);
    return true;
  }

  /**
   * An account made with email verification that hasn't been confirmed yet.
   * Accounts from before verification existed have no codes and sign in as
   * before (they can verify from Profile).
   */
  async function waitingForVerification(userId: string): Promise<boolean> {
    if (!mailer.configured) return false;
    const { rows } = await db
      .query<{ waiting: boolean }>(
        `SELECT NOT p.email_verified AND EXISTS (SELECT 1 FROM email_verifications v WHERE v.user_id = p.user_id) AS waiting
           FROM profiles p WHERE p.user_id = $1`,
        [userId],
      )
      .catch(() => ({ rows: [] as { waiting: boolean }[] }));
    return rows[0]?.waiting === true;
  }

  async function startSession(userId: string) {
    const sessionId = randomUUID();
    await db.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
      sessionId,
      userId,
      config.SESSION_DAYS,
    ]);
    return signToken(config, userId, sessionId);
  }

  /** Restores an account its owner deleted, if the 10 days are not over. */
  async function restoreDeletedAccount(userId: string): Promise<boolean> {
    if (!(await deletionGraceReady(db))) return false;
    const { rows } = await db.query(
      `UPDATE users SET status = 'active', deleted_at = NULL, delete_after = NULL, status_changed_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'deleted' AND delete_after > now() RETURNING id`,
      [userId],
    );
    return rows.length > 0;
  }

  /** Signing up with the email of an account in its 10-day window explains what to do. */
  async function refuseIfBeingDeleted(address: string): Promise<void> {
    if (!address || !(await deletionGraceReady(db))) return;
    const { rows } = await db.query<{ delete_after: Date | string }>(
      `SELECT delete_after FROM users WHERE lower(email) = lower($1) AND status = 'deleted' AND delete_after > now()`,
      [address],
    );
    if (!rows[0]) return;
    const when = formatDay(new Date(rows[0].delete_after));
    throw conflict(
      `This email belongs to an account that is being deleted. Sign in with your old password before ${when} to keep it, or sign up again after ${when}.`,
      'account_being_deleted',
    );
  }

  /**
   * Creates the account. With email set up (Brevo), a 6-digit code is emailed
   * and the account can be used only after POST /auth/verify-email. Without
   * email, the account works straight away and stays "not verified".
   */
  router.post('/register', limiter, async (req, res) => {
    const body = registerBody.parse(req.body);
    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    const id = randomUUID();
    const verify = mailer.configured;
    let code: string | null = null;
    try {
      await withVerifyTables(() =>
        db.transaction(async (tx) => {
          await tx.query(
            `INSERT INTO users (id, email, password_hash, full_name, phone, time_zone) VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, body.email, passwordHash, body.fullName, body.phone, zoneOrUtc(body.timeZone)],
          );
          await tx.query(`INSERT INTO profiles (user_id) VALUES ($1)`, [id]);
          if (body.accountType === 'caregiver') await setAccountType(tx, id, 'caregiver');
          if (verify) code = await storeVerificationCode(tx, id);
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        await refuseIfBeingDeleted(body.email);
        throw conflict('An account with this email already exists. Try signing in instead.', 'email_in_use');
      }
      throw error;
    }
    if (code) {
      verifyEmailLimiter.hit(body.email);
      emailVerificationCode(body.email, body.fullName, code);
      res.status(201).json({ verificationRequired: true, email: body.email });
      return;
    }
    sendWelcome(body.email, body.fullName);
    const token = await startSession(id);
    res.status(201).json({ token, user: { id, fullName: body.fullName, email: body.email, phone: body.phone, accountType: body.accountType } });
  });

  /**
   * Sign-up from an invitation. The code a patient sent shows who invited
   * them and the email the invitation is for; the caregiver account is made
   * for that email only, already linked to the patient (one person per
   * caregiver account). Email verification works as in /register.
   */
  router.post('/invitation', limiter, async (req, res) => {
    const link = await findPendingInvite(db, codeBody.parse(req.body ?? {}).code);
    const { rows } = await db.query(`SELECT 1 FROM users WHERE lower(email) = lower($1)`, [link.caregiverEmail]);
    res.json({
      patientName: link.patientName,
      caregiverName: link.caregiverName,
      relationship: link.relationship,
      email: link.caregiverEmail,
      permissions: link.permissions,
      // An account with this email already exists: sign in and enter the code instead.
      accountExists: Boolean(rows[0]),
      expiresAt: link.inviteExpiresAt,
    });
  });

  router.post('/register-caregiver', limiter, async (req, res) => {
    const body = caregiverRegisterBody.parse(req.body ?? {});
    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    const id = randomUUID();
    const verify = mailer.configured;
    let code: string | null = null;
    let address = '';
    try {
      await withVerifyTables(() =>
        db.transaction(async (tx) => {
          const pending = await findPendingInvite(tx, body.code);
          address = pending.caregiverEmail.toLowerCase();
          await tx.query(
            `INSERT INTO users (id, email, password_hash, full_name, phone, time_zone) VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, address, passwordHash, body.fullName, body.phone, zoneOrUtc(body.timeZone)],
          );
          await tx.query(`INSERT INTO profiles (user_id) VALUES ($1)`, [id]);
          await setAccountType(tx, id, 'caregiver');
          await activateInvite(tx, pending, id);
          if (verify) code = await storeVerificationCode(tx, id);
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        await refuseIfBeingDeleted(address);
        throw conflict('An account with this email already exists. Sign in, then enter the invitation code in Profile.', 'email_in_use');
      }
      throw error;
    }
    if (code) {
      verifyEmailLimiter.hit(address);
      emailVerificationCode(address, body.fullName, code);
      res.status(201).json({ verificationRequired: true, email: address });
      return;
    }
    sendWelcome(address, body.fullName);
    const token = await startSession(id);
    res.status(201).json({ token, user: { id, fullName: body.fullName, email: address, phone: body.phone, accountType: 'caregiver' } });
  });

  /**
   * The signed-in person closes their own account, after typing their
   * password. The account is marked deleted, every session ends and caregiver
   * connections end (the other people see why). For 10 days, signing in again
   * restores it (Premium included); after that the deletion is finished and
   * the email can sign up again (see account-deletion.ts). Records are kept.
   */
  router.post('/delete-account', deleteLimiter, requireAuth(config, db), async (req, res) => {
    const me = currentUser(req);
    const { password: typed } = deleteAccountBody.parse(req.body ?? {});
    const { rows } = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [me.id]);
    if (!rows[0] || !(await bcrypt.compare(typed, rows[0].password_hash))) {
      throw new ApiError(400, 'wrong_password', 'Your password is not correct. Nothing was deleted.');
    }
    const grace = await deletionGraceReady(db);
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE users SET status = 'deleted', deleted_at = now(), status_changed_at = now(), updated_at = now() WHERE id = $1`, [me.id]);
      if (grace) await tx.query(`UPDATE users SET delete_after = now() + make_interval(days => $2) WHERE id = $1`, [me.id, DELETE_GRACE_DAYS]);
      await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [me.id]);
      const note = 'This connection ended because the account was deleted by its owner.';
      const asPatient = await tx.query<{ id: string; patient_user_id: string; status: string }>(
        `UPDATE care_links SET status = CASE status WHEN 'pending' THEN 'cancelled' ELSE 'revoked' END, invite_code = NULL, updated_at = now()
          WHERE patient_user_id = $1 AND status IN ('pending', 'active') RETURNING id, patient_user_id, status`,
        [me.id],
      );
      const asCaregiver = await tx.query<{ id: string; patient_user_id: string; status: string }>(
        `UPDATE care_links SET status = 'left', updated_at = now()
          WHERE caregiver_user_id = $1 AND status = 'active' RETURNING id, patient_user_id, status`,
        [me.id],
      );
      for (const link of [...asPatient.rows, ...asCaregiver.rows]) {
        await tx.query(`INSERT INTO care_events (id, link_id, patient_user_id, type, description) VALUES ($1, $2, $3, $4, $5)`, [
          randomUUID(),
          link.id,
          link.patient_user_id,
          link.status,
          note,
        ]);
      }
      // With the 10-day window, Premium ends when the deletion is finished, so a restored account keeps it.
      if (!grace) await endPremium(tx, me.id, me.email, 'The account owner deleted their account.');
    });
    const content = brandedEmail({
      heading: grace ? 'Your Carevia account will be deleted' : 'Your Carevia account was deleted',
      paragraphs: grace
        ? [
            `Hello ${me.fullName},`,
            `Your Carevia account was closed at your request. You have been signed out on every device, and any caregiver connections have ended.`,
            `It will be deleted for good on ${dayAfter(DELETE_GRACE_DAYS)}. Changed your mind? Sign in to Carevia with your email and password before then and your account comes back.`,
            'After that date you can sign up again with this email as a new account.',
            'If you didn’t do this, sign in now to keep your account, then change your password.',
          ]
        : [
            `Hello ${me.fullName},`,
            'Your Carevia account was deleted at your request. You have been signed out on every device, and any caregiver connections have ended.',
            'If you didn’t do this, reply to this email straight away.',
          ],
    });
    sendInBackground(mailer, { to: me.email, subject: grace ? 'Your Carevia account will be deleted' : 'Your Carevia account was deleted', ...content }, 'Account deleted');
    res.json(grace ? { deleted: true, deleteAfterDays: DELETE_GRACE_DAYS } : { deleted: true });
  });

  /** The code from the email: confirms the address and signs in. */
  router.post('/verify-email', verifyLimiter, async (req, res) => {
    const body = verifyBody.parse(req.body ?? {});
    const { rows } = await db.query<{ id: string; full_name: string; email: string; phone: string; account_type: AccountType }>(
      `SELECT u.id, u.full_name, u.email, u.phone, ${ACCOUNT_TYPE_SQL} AS account_type FROM users u WHERE lower(u.email) = $1 AND u.status = 'active'`,
      [body.email],
    );
    const user = rows[0];
    if (!user) throw new ApiError(400, 'invalid_verification_code', 'This code is not correct or has expired. Please ask for a new code.');
    await confirmVerificationCode(db, user.id, body.code);
    sendWelcome(user.email, user.full_name);
    const token = await startSession(user.id);
    res.json({ token, user: toUser(user) });
  });

  /** Sends a new code. Same answer whether or not the email has an account waiting for one. */
  router.post('/verify-email/resend', verifyLimiter, async (req, res) => {
    if (!mailer.configured) throw new ApiError(501, 'email_not_configured', 'Email is not set up on this Carevia server yet.');
    const { email: address } = resetRequestBody.parse(req.body ?? {});
    const { rows } = await db.query<{ id: string; full_name: string; email: string; email_verified: boolean }>(
      `SELECT u.id, u.full_name, u.email, p.email_verified FROM users u JOIN profiles p ON p.user_id = u.id
        WHERE lower(u.email) = $1 AND u.status = 'active'`,
      [address],
    );
    const user = rows[0];
    if (user && !user.email_verified && !(await sendVerificationCode(user))) {
      throw new ApiError(429, 'too_many_attempts', 'Several codes were already sent to this email. Please check your inbox and spam folder, or try again in an hour.');
    }
    res.status(202).json({ ok: true });
  });

  /** Signed in (Profile): email a code to the account's address. */
  router.post('/email-verification', requireAuth(config, db), async (req, res) => {
    if (!mailer.configured) throw new ApiError(501, 'email_not_configured', 'Email is not set up on this Carevia server yet.');
    const me = currentUser(req);
    const { rows } = await db.query<{ email_verified: boolean }>(`SELECT email_verified FROM profiles WHERE user_id = $1`, [me.id]);
    if (rows[0]?.email_verified) {
      res.json({ emailVerified: true });
      return;
    }
    if (!(await sendVerificationCode({ id: me.id, email: me.email, full_name: me.fullName }))) {
      throw new ApiError(429, 'too_many_attempts', 'Several codes were already sent to this email. Please check your inbox and spam folder, or try again in an hour.');
    }
    res.status(202).json({ emailVerified: false, email: me.email });
  });

  /** Signed in (Profile): the code from the email. */
  router.post('/email-verification/confirm', verifyLimiter, requireAuth(config, db), async (req, res) => {
    const body = verifyMineBody.parse(req.body ?? {});
    await confirmVerificationCode(db, currentUser(req).id, body.code);
    res.json({ emailVerified: true });
  });

  router.post('/login', limiter, async (req, res) => {
    const body = loginBody.parse(req.body);
    const { rows } = await db.query<{ id: string; full_name: string; email: string; phone: string; password_hash: string; status: string; account_type: AccountType }>(
      `SELECT u.id, u.full_name, u.email, u.phone, u.password_hash, u.status, ${ACCOUNT_TYPE_SQL} AS account_type FROM users u WHERE lower(u.email) = $1`,
      [body.email],
    );
    const row = rows[0];
    const ok = await bcrypt.compare(body.password, row?.password_hash ?? DUMMY_HASH);
    // The owner deleted it less than 10 days ago: the right password brings it back.
    let restored = false;
    if (row && ok && row.status === 'deleted' && (await restoreDeletedAccount(row.id))) {
      row.status = 'active';
      restored = true;
      const welcome = brandedEmail({
        heading: 'Welcome back: your account was not deleted',
        paragraphs: [
          `Hello ${row.full_name},`,
          'You signed in to Carevia, so the deletion of your account was cancelled. Your medicines, schedules, prescriptions and plan are as you left them.',
          'Caregivers who helped you before need a new invitation: you can send one from the Caregivers page.',
          'If this wasn’t you, change your password straight away.',
        ],
      });
      sendInBackground(mailer, { to: row.email, subject: 'Your Carevia account was not deleted', ...welcome }, 'Account restored');
    }
    // A deleted account behaves as if it doesn't exist.
    if (!row || !ok || row.status === 'deleted') {
      // Same message whether the email exists or not.
      throw new ApiError(401, 'invalid_credentials', 'The email or password is not correct.');
    }
    if (row.status !== 'active') {
      // Only said after the right password, so it doesn't reveal which emails have accounts.
      throw new ApiError(403, 'account_deactivated', 'This account has been deactivated. Please contact the Carevia team for help.');
    }
    if (await waitingForVerification(row.id)) {
      // Only said after the right password. A new code is emailed (limited per hour).
      await sendVerificationCode(row);
      throw new ApiError(
        403,
        'email_not_verified',
        `Please confirm your email address first. We emailed a 6-digit code to ${row.email}.`,
      );
    }
    if (body.timeZone && isValidTimeZone(body.timeZone)) {
      await db.query(`UPDATE users SET time_zone = $2 WHERE id = $1`, [row.id, body.timeZone]);
    }
    const token = await startSession(row.id);
    res.json(restored ? { token, user: toUser(row), restored: true } : { token, user: toUser(row) });
  });

  router.get('/me', requireAuth(config, db), (req, res) => {
    const user = currentUser(req);
    res.json({ user: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, accountType: user.accountType } });
  });

  router.post('/logout', requireAuth(config, db), async (req, res) => {
    await db.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1`, [currentUser(req).sessionId]);
    res.status(204).end();
  });

  /**
   * Step 1: emails a 6-digit code. The answer is the same whether or not the
   * email has an account, so accounts can't be discovered. Without an email
   * service the server says so honestly (501).
   */
  router.post('/password-reset', resetLimiter, async (req, res) => {
    if (!mailer.configured) {
      throw new ApiError(
        501,
        'password_reset_unavailable',
        'Password reset by email is not available yet. Please contact the Carevia team for help with your account.',
      );
    }
    const { email: address } = resetRequestBody.parse(req.body ?? {});
    resetEmailLimiter.hit(address);
    const { rows } = await db.query<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email FROM users WHERE lower(email) = $1 AND status = 'active'`,
      [address],
    );
    const user = rows[0];
    if (user) {
      const code = newCode();
      const id = randomUUID();
      await withEmailTables(() =>
        db.transaction(async (tx) => {
          // Only the newest code works.
          await tx.query(`UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [user.id]);
          await tx.query(
            `INSERT INTO password_resets (id, user_id, code_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
            [id, user.id, hashResetCode(id, code), RESET_CODE_MINUTES],
          );
        }),
      );
      const content = brandedEmail({
        heading: 'Reset your Carevia password',
        paragraphs: [
          `Hello ${user.full_name},`,
          `Someone asked to reset the password of your Carevia account. Enter this code in the app to choose a new password. It works once and expires in ${RESET_CODE_MINUTES} minutes.`,
          'If this wasn’t you, ignore this email: your password stays the same.',
        ],
        highlight: { label: 'Your reset code', value: code },
      });
      sendInBackground(mailer, { to: user.email, subject: `${code} is your Carevia reset code`, ...content }, 'Password reset');
    }
    res.status(202).json({ ok: true });
  });

  /** Step 2: the code from the email and a new password. Every session is signed out afterwards. */
  router.post('/password-reset/confirm', resetLimiter, async (req, res) => {
    const body = resetConfirmBody.parse(req.body ?? {});
    const invalid = () => new ApiError(400, 'invalid_reset_code', 'This code is not correct or has expired. Please ask for a new code.');
    const { rows: users } = await db.query<{ id: string; full_name: string; email: string }>(
      `SELECT id, full_name, email FROM users WHERE lower(email) = $1 AND status = 'active'`,
      [body.email],
    );
    const user = users[0];
    if (!user) throw invalid();
    const { rows } = await withEmailTables(() =>
      db.query<{ id: string; code_hash: string; attempts: number }>(
        `SELECT id, code_hash, attempts FROM password_resets
          WHERE user_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
        [user.id],
      ),
    );
    const reset = rows[0];
    if (!reset) throw invalid();
    if (reset.attempts >= RESET_MAX_ATTEMPTS) {
      throw new ApiError(400, 'reset_code_locked', 'Too many wrong tries. Please ask for a new code.');
    }
    if (!sameHash(reset.code_hash, hashResetCode(reset.id, body.code))) {
      await db.query(`UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1`, [reset.id]);
      throw invalid();
    }
    const passwordHash = await bcrypt.hash(body.newPassword, BCRYPT_ROUNDS);
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [user.id, passwordHash]);
      await tx.query(`UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [user.id]);
      // The old password may be known to someone else: sign out everywhere.
      await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
    });
    // The owner is told by email, with a "This wasn't me" link.
    await notifyPasswordChanged(db, mailer, config, { kind: 'user', id: user.id, email: user.email, name: user.full_name }, true);
    res.status(204).end();
  });

  return router;
}

/** Sets the account type (db/10-caregiver-accounts.sql). */
export async function setAccountType(db: Queryable, userId: string, type: AccountType): Promise<void> {
  await withTables('10-caregiver-accounts.sql', 'Caregiver accounts', () =>
    db.query(`UPDATE users SET account_type = $2 WHERE id = $1`, [userId, type]),
  );
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505';
}

/** "16 December 2026": the day an account's deletion becomes final. */
function formatDay(d: Date): string {
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
function dayAfter(days: number): string {
  return formatDay(new Date(Date.now() + days * 86_400_000));
}

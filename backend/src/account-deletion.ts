/**
 * Deleting your own account gives you 10 days to change your mind
 * (db/14-account-deletion-grace.sql):
 *
 *   * POST /auth/delete-account marks the account deleted and sets
 *     users.delete_after = now + 10 days. It can't be used, and every session ends.
 *   * Signing in with the right password before then restores it.
 *   * After it, finishDueDeletions() clears the email, name, phone and password,
 *     so the email can sign up again, and ends Premium. Records are kept, as
 *     everywhere else in Carevia (nothing is erased).
 *
 * Accounts an administrator deleted have no delete_after: they are not restored
 * by signing in and their email stays taken.
 */
import { randomBytes } from 'node:crypto';

import bcrypt from 'bcryptjs';

import type { Db, Queryable } from './db.js';

export const DELETE_GRACE_DAYS = 10;
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** True once db/14 has run (the column exists). Checked once, then remembered. */
let graceReady: boolean | null = null;
export async function deletionGraceReady(db: Queryable): Promise<boolean> {
  if (graceReady === null) {
    graceReady = await db
      .query(`SELECT delete_after FROM users LIMIT 0`)
      .then(() => true)
      .catch(() => false);
  }
  return graceReady;
}

/** Premium ends with the account; payments already recorded are kept. */
export async function endPremium(tx: Queryable, userId: string, email: string, note: string): Promise<void> {
  const premium = await tx
    .query<{ current_period_end: unknown }>(
      `SELECT current_period_end FROM subscriptions WHERE user_id = $1 AND status = 'active' AND current_period_end > now() FOR UPDATE`,
      [userId],
    )
    .catch(() => ({ rows: [] as { current_period_end: unknown }[] }));
  if (!premium.rows[0]) return;
  await tx.query(
    `UPDATE subscriptions SET status = 'cancelled', cancelled_at = now(), current_period_end = LEAST(current_period_end, now()), updated_at = now() WHERE user_id = $1`,
    [userId],
  );
  await tx.query(
    `INSERT INTO subscription_history (user_id, action, period_end_before, period_end_after, note, admin_id, admin_email)
     VALUES ($1, 'cancelled', $2, now(), $3, NULL, $4)`,
    [userId, premium.rows[0].current_period_end, note, email],
  );
}

/** Finishes every deletion whose 10 days are over. Returns how many. */
export async function finishDueDeletions(db: Db, now = new Date()): Promise<number> {
  if (!(await deletionGraceReady(db))) return 0;
  const { rows } = await db.query<{ id: string; email: string }>(
    `SELECT id, email FROM users WHERE status = 'deleted' AND delete_after IS NOT NULL AND delete_after <= $1`,
    [now],
  );
  for (const user of rows) {
    // A password nobody knows: the account can never be signed in to again.
    const unusable = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    await db.transaction(async (tx) => {
      await endPremium(tx, user.id, user.email, 'The account owner deleted their account.');
      await tx.query(
        `UPDATE users
            SET email = $2, full_name = 'Deleted account', phone = '', password_hash = $3,
                delete_after = NULL, updated_at = now()
          WHERE id = $1 AND status = 'deleted'`,
        [user.id, `deleted+${user.id}@deleted.carevia.invalid`, unusable],
      );
      await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
    });
  }
  return rows.length;
}

/** Runs finishDueDeletions now and then every hour. Returns a function that stops it. */
export function startAccountDeletions(db: Db): () => void {
  const tick = () => {
    finishDueDeletions(db)
      .then((n) => n && console.log(`[carevia] finished ${n} account deletion${n === 1 ? '' : 's'} after the ${DELETE_GRACE_DAYS}-day window`))
      .catch((e: unknown) => console.warn(`[carevia] finishing account deletions failed: ${e instanceof Error ? e.message : String(e)}`));
  };
  tick();
  const timer = setInterval(tick, CHECK_EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}

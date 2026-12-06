import { createHash, randomBytes, randomUUID } from 'node:crypto';

import bcrypt from 'bcryptjs';
import express, { Router, type Request, type Response } from 'express';

import { recordAudit } from './admin/audit.js';
import { MIN_ADMIN_PASSWORD } from './admin/account-routes.js';
import type { Config } from './config.js';
import type { Db, Queryable } from './db.js';
import { brandedEmail, escapeHtml, sendInBackground, type Mailer } from './email.js';
import { rateLimit } from './http/rate-limit.js';

/**
 * "This wasn't me" after a password change (db/12-account-change-undo.sql).
 *
 * Whenever the password of an app account (patient or caregiver) or an admin
 * account changes, its owner is emailed. The email holds a link that works
 * once, for 7 days. Opening it undoes the change: the password that was just
 * set stops working, every device is signed out, and the owner chooses a new
 * password on the same page before anything else. (Going back to the old
 * password alone would not be safe: whoever made the change may know it.)
 *
 * Only a SHA-256 hash of the link's secret is stored.
 */

export const UNDO_DAYS = 7;
const BCRYPT_ROUNDS = 12;
const MIN_USER_PASSWORD = 8;
const MAX_PASSWORD = 128;

export interface PasswordOwner {
  kind: 'user' | 'admin';
  id: string;
  email: string;
  name: string;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const publicUrl = (config: Config) => config.PUBLIC_URL ?? `http://localhost:${config.PORT}`;

/**
 * Emails the owner that their password changed, with a "This wasn't me"
 * link. Best effort: never throws, so a failed email never stops the change.
 * Without email set up, nothing is sent (and no link is created).
 */
export async function notifyPasswordChanged(
  db: Queryable,
  mailer: Mailer,
  config: Config,
  owner: PasswordOwner,
  signedOutEverywhere: boolean,
): Promise<void> {
  if (!mailer.configured) return;
  let url: string | null = null;
  try {
    const token = randomBytes(32).toString('base64url');
    await db.query(
      `INSERT INTO password_change_undos (id, user_id, admin_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`,
      [randomUUID(), owner.kind === 'user' ? owner.id : null, owner.kind === 'admin' ? owner.id : null, hashToken(token), UNDO_DAYS],
    );
    url = `${publicUrl(config)}/account/secure/${token}`;
  } catch (error) {
    // Most likely db/12-account-change-undo.sql has not been run: still warn the owner.
    console.error(`[carevia] "This wasn't me" link not created: ${error instanceof Error ? error.message : String(error)}`);
  }

  const account = owner.kind === 'admin' ? 'Carevia admin account' : 'Carevia account';
  const content = brandedEmail({
    heading: 'Your password was changed',
    paragraphs: [
      `Hello ${owner.name},`,
      `The password of your ${account} (${owner.email}) was changed on ${new Date().toUTCString()}.${
        signedOutEverywhere ? ' Every device was signed out.' : ''
      }`,
      'If this was you, you don’t need to do anything.',
      url
        ? `If it wasn’t you, press the button below within ${UNDO_DAYS} days. We will undo the change, sign out every device, and ask you to choose a new password.`
        : owner.kind === 'admin'
          ? 'If it wasn’t you, reset your password at once from the admin sign-in page’s reset address, and tell a super administrator.'
          : 'If it wasn’t you, reset your password at once with “Forgot password?” in the app, and contact the Carevia team.',
    ],
    ...(url ? { button: { label: 'This wasn’t me – secure my account', url } } : {}),
    footer: 'Carevia will never ask for your password by email. If you didn’t make this change, consider changing your email password too.',
  });
  sendInBackground(mailer, { to: owner.email, subject: 'Your Carevia password was changed', ...content }, 'Password changed');
}

// ---------------------------------------------------------------------------
// The page the link opens, served by this server (plain HTML, no scripts).
// ---------------------------------------------------------------------------

function page(res: Response, status: number, title: string, body: string) {
  // Its own strict policy: no scripts at all, styles inline, and the form may only post back here.
  // The default policy's "upgrade-insecure-requests" is left out on plain http (e.g. a home network
  // address in PUBLIC_URL): it made the browser send the form to an https address that doesn't exist.
  const secure = res.req.secure;
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'${secure ? '; upgrade-insecure-requests' : ''}`,
  );
  if (!secure) res.removeHeader('Strict-Transport-Security');
  res
    .status(status)
    .type('html')
    .send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)} · Carevia</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#E8F8F0;font-family:Arial,Helvetica,sans-serif;color:#103D32;display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:100%;max-width:440px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(6,75,59,.08)}
.top{background:#075943;color:#fff;padding:18px 24px;font-size:20px;font-weight:bold}.in{padding:24px}
h1{margin:0 0 12px;font-size:21px;color:#064B3B}p{margin:0 0 12px;line-height:1.5}.muted{color:#4E6A61;font-size:14px}
label{display:block;font-weight:bold;font-size:14px;margin:16px 0 6px}
input{width:100%;padding:12px 14px;border:1px solid #BFD9CF;border-radius:12px;font-size:16px}
input:focus{outline:2px solid #079B70;border-color:#079B70}
button{margin-top:20px;width:100%;padding:13px;border:0;border-radius:12px;background:#075943;color:#fff;font-size:16px;font-weight:bold;cursor:pointer}
button:hover{background:#064B3B}.error{background:#FDECEC;color:#A42A2A;padding:10px 12px;border-radius:10px;font-size:14px;font-weight:bold}
.ok{background:#E4F4EC;color:#075943;padding:10px 12px;border-radius:10px;font-weight:bold}
</style></head><body><main class="card"><div class="top">Carevia</div><div class="in">${body}</div></main></body></html>`);
}

const linkGone = (res: Response) =>
  page(
    res,
    410,
    'Link not valid',
    `<h1>This link no longer works</h1>
<p>It was already used, it expired after ${UNDO_DAYS} days, or the account is closed.</p>
<p class="muted">If you still think someone else changed your password, use “Forgot password?” to set a new one, and contact the Carevia team.</p>`,
  );

function form(res: Response, owner: Row, error?: string) {
  const min = owner.admin_id ? MIN_ADMIN_PASSWORD : MIN_USER_PASSWORD;
  page(
    res,
    error ? 400 : 200,
    'Secure your account',
    `<h1>Secure your account</h1>
<p>You said you didn’t change the password of <strong>${escapeHtml(owner.email)}</strong>.</p>
<p class="muted">When you continue, the password that was just set stops working, every device is signed out, and the password you choose here becomes the only one.</p>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
<form method="post" autocomplete="off">
<label for="p1">New password</label>
<input id="p1" name="newPassword" type="password" autocomplete="new-password" minlength="${min}" maxlength="${MAX_PASSWORD}" required>
<p class="muted" style="margin-top:6px">At least ${min} characters. Don’t reuse the old one.</p>
<label for="p2">Repeat the new password</label>
<input id="p2" name="repeat" type="password" autocomplete="new-password" minlength="${min}" maxlength="${MAX_PASSWORD}" required>
<button type="submit">Undo the change and save my new password</button>
</form>`,
  );
}

type Row = {
  undo_id: string;
  user_id: string | null;
  admin_id: string | null;
  email: string;
  name: string;
};

async function findValid(db: Db, token: string): Promise<Row | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const { rows } = await db.query<Row>(
    `SELECT x.id AS undo_id, x.user_id, x.admin_id,
            COALESCE(u.email, a.email) AS email, COALESCE(u.full_name, a.full_name) AS name
       FROM password_change_undos x
       LEFT JOIN users u ON u.id = x.user_id AND u.status = 'active'
       LEFT JOIN admin_users a ON a.id = x.admin_id AND a.status = 'active'
      WHERE x.token_hash = $1 AND x.used_at IS NULL AND x.expires_at > now()
        AND (u.id IS NOT NULL OR a.id IS NOT NULL)`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

/** GET and POST /account/secure/:token — the page the "This wasn't me" link opens. */
export function passwordUndoRoutes(db: Db, mailer: Mailer): Router {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
  const formBody = express.urlencoded({ extended: false, limit: '10kb' });

  const load = async (req: Request) => findValid(db, String(req.params.token ?? '')).catch(() => null);

  router.get('/:token', limiter, async (req, res) => {
    const owner = await load(req);
    if (!owner) return linkGone(res);
    form(res, owner);
  });

  router.post('/:token', limiter, formBody, async (req, res) => {
    const owner = await load(req);
    if (!owner) return linkGone(res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    const repeat = typeof body.repeat === 'string' ? body.repeat : '';
    const min = owner.admin_id ? MIN_ADMIN_PASSWORD : MIN_USER_PASSWORD;
    if (next.length < min || next.length > MAX_PASSWORD) return form(res, owner, `Use ${min} to ${MAX_PASSWORD} characters.`);
    if (next !== repeat) return form(res, owner, 'The two passwords do not match.');
    if (next.trim().toLowerCase() === owner.email.toLowerCase()) return form(res, owner, 'Your password can’t be your email address.');

    const hash = await bcrypt.hash(next, BCRYPT_ROUNDS);
    const ended = await db.transaction(async (tx) => {
      // Claim the link first, so it can only ever be used once.
      const claimed = await tx.query(`UPDATE password_change_undos SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [owner.undo_id]);
      if (claimed.rows.length === 0) return null;
      if (owner.user_id) {
        await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [owner.user_id, hash]);
        await tx.query(`UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [owner.user_id]);
        await tx.query(`UPDATE password_change_undos SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [owner.user_id]);
        const r = await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL RETURNING id`, [owner.user_id]);
        return r.rows.length;
      }
      await tx.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`, [owner.admin_id, hash]);
      await tx.query(`UPDATE admin_password_resets SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [owner.admin_id]);
      await tx.query(`UPDATE password_change_undos SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL`, [owner.admin_id]);
      const r = await tx.query(`UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL RETURNING id`, [owner.admin_id]);
      return r.rows.length;
    });
    if (ended === null) return linkGone(res);

    if (owner.admin_id) {
      await recordAudit(db, req, {
        admin: { id: owner.admin_id, email: owner.email },
        action: 'admin.password_change_undone',
        target: { type: 'admin', id: owner.admin_id, label: owner.email },
        result: 'success',
        details: { sessionsEnded: ended },
      }).catch(() => undefined);
    }

    // A confirmation, without a new link: this change was the owner's own.
    const content = brandedEmail({
      heading: 'Your account is secure again',
      paragraphs: [
        `Hello ${owner.name},`,
        'We undid the password change you reported and signed out every device. The password you just chose is now the only one that works.',
        'If you didn’t do this either, contact the Carevia team straight away.',
      ],
    });
    sendInBackground(mailer, { to: owner.email, subject: 'Your Carevia account is secure again', ...content }, 'Password change undone');

    page(
      res,
      200,
      'Account secured',
      `<p class="ok">Done. Your account is secure.</p>
<h1>The change was undone</h1>
<p>Every device was signed out. Sign in again with your new password${owner.admin_id ? ' on the admin sign-in page' : ' in the Carevia app'}.</p>
<p class="muted">You can close this page.</p>`,
    );
  });

  return router;
}

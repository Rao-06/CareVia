-- Carevia: email verification codes (patients) and sign-in codes (admins).
-- Run once, after 08-email.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/09-email-verification.sql
--
-- Codes are 6 digits, emailed through Brevo, stored only as a hash, valid
-- 15 minutes (admin sign-in: 10), at most 5 tries, and used once.
-- - email_verifications: a new patient confirms their email address before
--   the account can be used; existing patients can verify from Profile.
-- - admin_login_codes: the second step of admin sign-in, after the password.
--
-- Additive: two new tables. Nothing existing changes. Safe to run again.

BEGIN;

CREATE TABLE IF NOT EXISTS email_verifications (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_verifications_user ON email_verifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_login_codes (
  id          uuid PRIMARY KEY,
  admin_id    uuid NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_login_codes_admin ON admin_login_codes (admin_id, created_at DESC);

COMMIT;

-- Carevia: email features (password reset codes, medicine-time reminder emails).
-- Run once, after 01-schema.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/08-email.sql
--
-- Email is sent through Brevo when BREVO_API_KEY and EMAIL_FROM are set in
-- backend/.env. These tables only hold what the features need:
-- - password_resets: one-time 6-digit codes, stored only as a hash, valid 15
--   minutes, at most 5 tries.
-- - email_preferences: whether the patient asked for reminder emails (off
--   unless they turn it on in the app).
-- - dose_reminder_emails: which doses were already emailed, so a reminder is
--   never sent twice. No medicine details are stored here.
--
-- Additive: three new tables. Nothing existing changes. Safe to run again.

BEGIN;

CREATE TABLE IF NOT EXISTS password_resets (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_preferences (
  user_id         uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  dose_reminders  boolean NOT NULL DEFAULT false,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dose_reminder_emails (
  user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dose_id  text NOT NULL,
  sent_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dose_id)
);

COMMIT;

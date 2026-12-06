-- Carevia: caregiver leave requests, and admin password reset by email.
-- Run once, after 10-caregiver-accounts.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/11-leave-requests-and-admin-reset.sql
--
-- - care_links.leave_requested_at: a caregiver asked to stop helping. The
--   connection stays active until the patient approves (it then ends as
--   'left') or keeps them (the request is cleared).
-- - care_events: two more history entries (leave_requested, leave_declined).
-- - admin_password_resets: 6-digit codes an administrator gets by email to
--   set a new password (stored only as a hash, like the other codes).
--
-- Additive: one new column, one new table, a wider list of history types.
-- No data is changed or removed. Safe to run again.

BEGIN;

ALTER TABLE care_links ADD COLUMN IF NOT EXISTS leave_requested_at timestamptz;

ALTER TABLE care_events DROP CONSTRAINT IF EXISTS care_events_type_check;
ALTER TABLE care_events ADD CONSTRAINT care_events_type_check CHECK (type IN (
  'invited', 'accepted', 'declined', 'permissions_changed', 'revoked', 'cancelled', 'left', 'dose_recorded',
  'suggested', 'suggestion_kept', 'suggestion_removed', 'leave_requested', 'leave_declined'
));

CREATE TABLE IF NOT EXISTS admin_password_resets (
  id          uuid PRIMARY KEY,
  admin_id    uuid NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_password_resets_admin ON admin_password_resets (admin_id, created_at DESC);

COMMIT;

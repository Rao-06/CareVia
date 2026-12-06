-- Carevia: "This wasn't me" links after a password change.
-- Run once, after 11-leave-requests-and-admin-reset.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/12-account-change-undo.sql
--
-- When the password of an app account or an admin account changes, its owner
-- is emailed a link. If they did not make the change, the link undoes it:
-- the new password stops working, every device is signed out, and they choose
-- a password of their own. Only a hash of the link's secret is stored; a link
-- works once and expires after 7 days.
--
-- Additive: one new table. No data is changed or removed. Safe to run again.

BEGIN;

CREATE TABLE IF NOT EXISTS password_change_undos (
  id          uuid PRIMARY KEY,
  user_id     uuid REFERENCES users (id) ON DELETE CASCADE,
  admin_id    uuid REFERENCES admin_users (id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT password_change_undos_one_owner CHECK ((user_id IS NULL) <> (admin_id IS NULL))
);
CREATE INDEX IF NOT EXISTS password_change_undos_user ON password_change_undos (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS password_change_undos_admin ON password_change_undos (admin_id) WHERE admin_id IS NOT NULL;

COMMIT;

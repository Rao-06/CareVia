-- Carevia: account status for the admin dashboard (deactivate, reactivate,
-- delete). Run once, after 02-admin.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/03-account-status.sql
--
-- Additive: new columns with defaults, so every existing account becomes
-- 'active' and nothing else changes. The backend refuses to start until this
-- has been run, because sign-in now checks the status.

BEGIN;

ALTER TABLE users
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated', 'deleted')),
  ADD COLUMN status_changed_at timestamptz,
  -- Set when an administrator deletes the account. Deletion is "soft": the
  -- account can no longer be used, but its rows are kept until a retention
  -- policy decides when they are erased.
  ADD COLUMN deleted_at timestamptz;

-- Admin lists filter and sort by these.
CREATE INDEX users_status ON users (status);
CREATE INDEX users_created_at ON users (created_at);
-- "Last sign-in" is the newest session of a user.
CREATE INDEX sessions_user_created ON sessions (user_id, created_at DESC);
CREATE INDEX care_links_accepted_at ON care_links (accepted_at) WHERE accepted_at IS NOT NULL;

COMMIT;

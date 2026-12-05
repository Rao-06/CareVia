-- Carevia admin dashboard: administrators, their sign-in sessions and the
-- audit log. Run once, after 01-schema.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/02-admin.sql
--
-- Additive only: it creates new tables and changes nothing that exists.
-- Administrators are NOT rows in "users": a patient or caregiver account can
-- never become an admin, and an admin sign-in never works in the mobile app.

BEGIN;

CREATE TABLE admin_users (
  id                   uuid PRIMARY KEY,
  email                text NOT NULL,
  password_hash        text NOT NULL,             -- bcrypt; the password itself is never stored
  full_name            text NOT NULL,
  -- super_admin: everything, including managing other admins and plan settings.
  -- admin: day-to-day account and subscription administration.
  role                 text NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin')),
  status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at        timestamptz,
  password_changed_at  timestamptz NOT NULL DEFAULT now(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admin_users_email_unique ON admin_users (lower(email));

-- One row per admin sign-in. The browser holds a random token in an HttpOnly
-- cookie; only its SHA-256 hash is stored, so a database leak can't be replayed.
CREATE TABLE admin_sessions (
  id            uuid PRIMARY KEY,
  admin_id      uuid NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  token_hash    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  user_agent    text
);
CREATE UNIQUE INDEX admin_sessions_token_unique ON admin_sessions (token_hash);
CREATE INDEX admin_sessions_admin ON admin_sessions (admin_id);

-- Every important admin action. Append-only: the triggers below refuse any
-- UPDATE, DELETE or TRUNCATE, so entries can't be changed or removed through
-- the application's database user. No foreign key to admin_users, so the
-- record survives even if an admin account is removed; the admin's email is
-- copied in for the same reason. Never holds medical information.
CREATE TABLE admin_audit_log (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at            timestamptz NOT NULL DEFAULT now(),
  admin_id      uuid,
  admin_email   text,
  action        text NOT NULL,                     -- e.g. 'admin.login', 'user.deactivate'
  target_type   text,                              -- e.g. 'user', 'subscription'
  target_id     text,
  target_label  text,                              -- e.g. the user's email at the time
  result        text NOT NULL CHECK (result IN ('success', 'failure', 'denied')),
  details       jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip            text
);
CREATE INDEX admin_audit_log_at ON admin_audit_log (at DESC);
CREATE INDEX admin_audit_log_admin ON admin_audit_log (admin_id, at DESC);
CREATE INDEX admin_audit_log_target ON admin_audit_log (target_type, target_id);

CREATE FUNCTION admin_audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_log is append-only: entries cannot be changed or deleted';
END;
$$;

CREATE TRIGGER admin_audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION admin_audit_log_append_only();

CREATE TRIGGER admin_audit_log_no_truncate
  BEFORE TRUNCATE ON admin_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION admin_audit_log_append_only();

COMMIT;

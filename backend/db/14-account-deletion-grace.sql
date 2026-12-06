-- Carevia: a 10-day window after someone deletes their own account.
-- Run once, after 13-plan-offers-and-free-mode.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/14-account-deletion-grace.sql
--
-- Additive: one new nullable column. Nothing is erased.
--   * delete_after: set when the owner deletes their account. Signing in before
--     then restores it. After it, the server finishes the deletion: the email,
--     name, phone and password are cleared so the email can sign up again; the
--     account's records are kept.
--   * Accounts an administrator deleted keep delete_after NULL: they are not
--     restored by signing in and their email stays taken, as before.
--   * Accounts their owners already deleted get the same 10 days from when
--     they were deleted.

BEGIN;

ALTER TABLE users ADD COLUMN delete_after timestamptz;

CREATE INDEX users_delete_after ON users (delete_after) WHERE delete_after IS NOT NULL;

UPDATE users u
   SET delete_after = u.deleted_at + interval '10 days'
 WHERE u.status = 'deleted'
   AND u.deleted_at IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM admin_audit_log a
      WHERE a.action = 'user.delete' AND a.target_type = 'user' AND a.target_id = u.id::text AND a.result = 'success'
   );

COMMIT;

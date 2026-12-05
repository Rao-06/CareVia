-- Carevia: plan benefits, for the admin dashboard's Plans page.
-- Run once, after 05-subscriptions.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/06-plan-benefits.sql
--
-- Additive: one new column, empty to start. Benefits are the short selling
-- points an administrator writes for each plan ("Priority support", …). They
-- are separate from the plan FEATURES, which describe what the mobile app
-- actually does and are kept in the backend code (src/admin/plans.ts).
-- Nothing reads benefits to decide access, and existing subscriptions are
-- not affected.

BEGIN;

ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS benefits jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_benefits_list;
ALTER TABLE plans
  ADD CONSTRAINT plans_benefits_list CHECK (jsonb_typeof(benefits) = 'array' AND jsonb_array_length(benefits) <= 12);

COMMIT;

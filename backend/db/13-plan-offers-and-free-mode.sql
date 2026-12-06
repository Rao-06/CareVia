-- Carevia: more Premium offers, and a switch that makes everything free.
-- Run once, after 12-account-change-undo.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/13-plan-offers-and-free-mode.sql
--
-- - plans: a super administrator can add paid offers next to Premium (for
--   example "Premium 6 months" or "Premium Yearly"), each with its own name,
--   price, period and benefits. Every paid offer unlocks the same Premium
--   features. Basic stays the one free plan. An offer can be hidden (active =
--   false) and, if nobody has asked to pay for it, deleted.
-- - payment_requests.plan_code: which offer a patient paid for. Older
--   requests have none and count as the main "premium" plan.
-- - app_settings: "plans_enabled". When a super administrator turns plans
--   off, every account can use every feature for free and the app hides
--   plans and prices. Subscriptions and payments already recorded are kept.
--
-- Additive: new columns with defaults, one new table, a looser check on plan
-- codes. No data is changed or removed. Safe to run again.

BEGIN;

ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_code_check;
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_code_format;
ALTER TABLE plans ADD CONSTRAINT plans_code_format CHECK (code ~ '^[a-z0-9][a-z0-9-]{1,39}$');
ALTER TABLE plans ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- Basic is always shown.
ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_basic_active;
ALTER TABLE plans ADD CONSTRAINT plans_basic_active CHECK (code <> 'basic' OR active);

ALTER TABLE payment_requests ADD COLUMN IF NOT EXISTS plan_code text REFERENCES plans (code);

CREATE TABLE IF NOT EXISTS app_settings (
  key                  text PRIMARY KEY CHECK (key IN ('plans_enabled')),
  value                jsonb NOT NULL,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by_admin_id  uuid REFERENCES admin_users (id) ON DELETE SET NULL
);
INSERT INTO app_settings (key, value) VALUES ('plans_enabled', 'true'::jsonb) ON CONFLICT (key) DO NOTHING;

COMMIT;

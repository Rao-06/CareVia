-- Carevia: the Basic and Premium plans, for the admin dashboard (Module 8).
-- Run once, after 03-account-status.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/04-plans.sql
--
-- Additive: one new table. The mobile app does not read it, and nothing else
-- changes. Premium starts with NO price: a super administrator sets it on the
-- Plans page, so no price is ever guessed.
--
-- A plan's price is what NEW subscriptions will cost. It is not revenue:
-- revenue only ever comes from verified payment records.

BEGIN;

CREATE TABLE plans (
  code                 text PRIMARY KEY CHECK (code IN ('basic', 'premium')),
  name                 text NOT NULL,
  description          text NOT NULL,
  -- In the currency's minor unit (paisa, cents). NULL = not set yet.
  price_minor          bigint CHECK (price_minor IS NULL OR price_minor >= 0),
  currency             text NOT NULL DEFAULT 'PKR' CHECK (currency ~ '^[A-Z]{3}$'),
  -- How long one payment lasts. NULL = not set yet (or, for Basic, no end).
  period_months        integer CHECK (period_months IS NULL OR period_months IN (1, 3, 6, 12)),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by_admin_id  uuid REFERENCES admin_users (id) ON DELETE SET NULL,
  -- Basic is free, always.
  CONSTRAINT plans_basic_free CHECK (code <> 'basic' OR (price_minor = 0 AND period_months IS NULL))
);

INSERT INTO plans (code, name, description, price_minor, currency, period_months) VALUES
  ('basic', 'Basic', 'The free plan: everything needed to manage medicines by hand, with reminders and history.', 0, 'PKR', NULL),
  ('premium', 'Premium', 'Everything in Basic, plus AI prescription reading and extra caregiver features.', NULL, 'PKR', NULL)
ON CONFLICT (code) DO NOTHING;

COMMIT;

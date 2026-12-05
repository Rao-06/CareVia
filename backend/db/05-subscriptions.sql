-- Carevia: Premium subscriptions and manually verified payments (Modules 9–10).
-- Run once, after 04-plans.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/05-subscriptions.sql
--
-- How it works: a user pays outside the app (bank transfer, JazzCash…). An
-- administrator checks the payment, records it here, and adds days of
-- Premium. Days are added to the current end date while Premium is running,
-- or counted from now when it has ended. Revenue only ever comes from these
-- recorded, verified payments.
--
-- Additive: three new tables. Nothing existing changes.

BEGIN;

-- One row per user who has ever had Premium: the current state.
CREATE TABLE subscriptions (
  user_id               uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  plan                  text NOT NULL DEFAULT 'premium' CHECK (plan = 'premium'),
  -- 'active' with an end date in the past means expired.
  status                text NOT NULL CHECK (status IN ('active', 'cancelled')),
  started_at            timestamptz NOT NULL,   -- first time Premium began
  current_period_start  timestamptz NOT NULL,
  current_period_end    timestamptz NOT NULL,
  cancelled_at          timestamptz,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_period_end ON subscriptions (current_period_end);

-- Payments an administrator checked and recorded. Never deleted: a mistake
-- is voided (with a reason), which removes it from revenue.
CREATE TABLE subscription_payments (
  id                    uuid PRIMARY KEY,
  user_id               uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  amount_minor          bigint NOT NULL CHECK (amount_minor > 0),     -- paisa, cents
  currency              text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  method                text NOT NULL CHECK (method IN ('bank_transfer', 'jazzcash', 'easypaisa', 'card', 'cash', 'other')),
  reference             text,                                          -- transaction ID on the receipt
  paid_on               date NOT NULL,                                 -- when the money was received
  note                  text,
  status                text NOT NULL DEFAULT 'verified' CHECK (status IN ('verified', 'voided')),
  verified_by_admin_id  uuid REFERENCES admin_users (id) ON DELETE SET NULL,
  verified_by_email     text NOT NULL,
  verified_at           timestamptz NOT NULL DEFAULT now(),
  voided_by_admin_id    uuid REFERENCES admin_users (id) ON DELETE SET NULL,
  voided_by_email       text,
  voided_at             timestamptz,
  void_reason           text,
  CHECK ((status = 'voided') = (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
-- The same receipt can't be recorded twice.
CREATE UNIQUE INDEX subscription_payments_reference ON subscription_payments (method, lower(reference)) WHERE reference IS NOT NULL;
CREATE INDEX subscription_payments_paid_on ON subscription_payments (paid_on);
CREATE INDEX subscription_payments_user ON subscription_payments (user_id);

-- Every change to a subscription, in order. Append-only.
CREATE TABLE subscription_history (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id               uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- activated: Premium started (first time, or again after it ended)
  -- extended:  days added while Premium was running (a renewal)
  action                text NOT NULL CHECK (action IN ('activated', 'extended', 'cancelled')),
  days                  integer CHECK (days IS NULL OR days > 0),
  period_end_before     timestamptz,
  period_end_after      timestamptz,
  payment_id            uuid REFERENCES subscription_payments (id),
  complimentary         boolean NOT NULL DEFAULT false,               -- days given without a payment
  note                  text,
  admin_id              uuid REFERENCES admin_users (id) ON DELETE SET NULL,
  admin_email           text NOT NULL,
  at                    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscription_history_user ON subscription_history (user_id, at);
CREATE INDEX subscription_history_at ON subscription_history (at);

-- History can't be rewritten.
CREATE FUNCTION subscription_history_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'subscription_history is append-only';
END;
$$;
CREATE TRIGGER subscription_history_no_update BEFORE UPDATE OR DELETE ON subscription_history
  FOR EACH ROW EXECUTE FUNCTION subscription_history_append_only();
CREATE TRIGGER subscription_history_no_truncate BEFORE TRUNCATE ON subscription_history
  FOR EACH STATEMENT EXECUTE FUNCTION subscription_history_append_only();

-- A payment is never deleted, and once recorded only its void fields can
-- change, once.
CREATE FUNCTION subscription_payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'payments are never deleted: void them instead';
  END IF;
  -- Voiding happens once; after that the void details are fixed too.
  IF OLD.status = 'voided' AND (NEW.status <> OLD.status OR NEW.voided_at IS DISTINCT FROM OLD.voided_at
     OR NEW.void_reason IS DISTINCT FROM OLD.void_reason OR NEW.voided_by_email IS DISTINCT FROM OLD.voided_by_email) THEN
    RAISE EXCEPTION 'a voided payment cannot be changed';
  END IF;
  -- The payment itself never changes. (Admin ids may become NULL if an admin row is removed.)
  IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.amount_minor <> OLD.amount_minor
     OR NEW.currency <> OLD.currency OR NEW.method <> OLD.method OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.paid_on <> OLD.paid_on OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.verified_by_email <> OLD.verified_by_email OR NEW.verified_at <> OLD.verified_at THEN
    RAISE EXCEPTION 'a recorded payment can only be voided';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER subscription_payments_guard BEFORE UPDATE OR DELETE ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION subscription_payments_guard();
CREATE TRIGGER subscription_payments_no_truncate BEFORE TRUNCATE ON subscription_payments
  FOR EACH STATEMENT EXECUTE FUNCTION subscription_history_append_only();

COMMIT;

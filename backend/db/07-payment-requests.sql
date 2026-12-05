-- Carevia: Premium payment requests sent from the app.
-- Run once, after 05-subscriptions.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/07-payment-requests.sql
--
-- How it works: the patient pays Carevia by bank transfer or Easypaisa
-- outside the app, then sends the transaction ID and a screenshot of the
-- receipt from the app. An administrator compares them with the account
-- statement and either approves the request (which records a verified
-- payment and adds Premium days, as before) or rejects it with a reason.
-- Nothing is ever charged by the app.
--
-- Additive: one new table. Nothing existing changes. Safe to run again.

BEGIN;

CREATE TABLE IF NOT EXISTS payment_requests (
  id                    uuid PRIMARY KEY,
  user_id               uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  plan                  text NOT NULL DEFAULT 'premium' CHECK (plan = 'premium'),
  -- Which Carevia account the patient says they paid into.
  method                text NOT NULL CHECK (method IN ('bank_transfer', 'easypaisa')),
  transaction_id        text NOT NULL CHECK (length(transaction_id) BETWEEN 4 AND 80),
  -- The receipt screenshot, stored privately like prescription photos.
  screenshot_path       text NOT NULL,
  screenshot_type       text NOT NULL,
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at          timestamptz NOT NULL DEFAULT now(),
  reviewed_by_admin_id  uuid REFERENCES admin_users (id) ON DELETE SET NULL,
  reviewed_by_email     text,
  reviewed_at           timestamptz,
  review_note           text,
  -- The verified payment recorded when the request was approved.
  payment_id            uuid REFERENCES subscription_payments (id),
  CHECK ((status = 'pending') = (reviewed_at IS NULL)),
  CHECK (status <> 'rejected' OR review_note IS NOT NULL)
);

-- One request waiting at a time per patient.
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_one_pending ON payment_requests (user_id) WHERE status = 'pending';
-- The same transaction can't be sent twice (unless an earlier attempt was rejected).
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_transaction ON payment_requests (method, lower(transaction_id)) WHERE status <> 'rejected';
CREATE INDEX IF NOT EXISTS payment_requests_status ON payment_requests (status, submitted_at);
CREATE INDEX IF NOT EXISTS payment_requests_user ON payment_requests (user_id, submitted_at);

COMMIT;

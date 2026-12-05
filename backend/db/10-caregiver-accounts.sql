-- Carevia: caregiver accounts and caregiver suggestions.
-- Run once, after 09-email-verification.sql, connected to "carevia" as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/10-caregiver-accounts.sql
--
-- - users.account_type: 'patient' (takes medicines; the default, so every
--   existing account stays a patient) or 'caregiver' (helps someone else:
--   no plans, cannot invite caregivers, Home shows the people they help).
-- - care_suggestions: a medicine or a prescription photo a caregiver sends
--   for the patient. Nothing is added to the patient's records until the
--   patient keeps it; a removed suggestion's photo is deleted.
-- - care_events: three more history entries (suggested, kept, removed).
--
-- Additive: one new column with a default, one new table, a wider list of
-- history types. No data is changed or removed. Safe to run again.

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'patient';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_account_type_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_account_type_check CHECK (account_type IN ('patient', 'caregiver'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS care_suggestions (
  id                  uuid PRIMARY KEY,
  link_id             uuid NOT NULL REFERENCES care_links (id) ON DELETE CASCADE,
  patient_user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  caregiver_user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  caregiver_name      text NOT NULL,
  kind                text NOT NULL CHECK (kind IN ('medicine', 'prescription')),
  -- medicine: the medicine details; prescription: { notes }
  payload             jsonb NOT NULL,
  image_file          text,
  image_type          text,
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'kept', 'removed')),
  -- The medicine or prescription created when the patient kept it.
  result_id           uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  decided_at          timestamptz
);
CREATE INDEX IF NOT EXISTS care_suggestions_patient ON care_suggestions (patient_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS care_suggestions_caregiver ON care_suggestions (caregiver_user_id, created_at DESC);

ALTER TABLE care_events DROP CONSTRAINT IF EXISTS care_events_type_check;
ALTER TABLE care_events ADD CONSTRAINT care_events_type_check CHECK (type IN (
  'invited', 'accepted', 'declined', 'permissions_changed', 'revoked', 'cancelled', 'left', 'dose_recorded',
  'suggested', 'suggestion_kept', 'suggestion_removed'
));

COMMIT;

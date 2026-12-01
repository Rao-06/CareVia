-- Carevia schema. Run once, connected to the "carevia" database as carevia_app:
--
--   "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/01-schema.sql
--
-- Calendar dates (no time) are stored as 'YYYY-MM-DD' text so they never shift
-- by a day between time zones. Moments in time are timestamptz.

BEGIN;

CREATE TABLE users (
  id             uuid PRIMARY KEY,
  email          text NOT NULL,
  password_hash  text NOT NULL,             -- bcrypt; the password itself is never stored
  full_name      text NOT NULL,
  phone          text NOT NULL DEFAULT '',
  time_zone      text NOT NULL DEFAULT 'UTC', -- IANA name from the phone, used to plan the patient's doses
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

-- One row per sign-in. Signing out revokes the row, so the token stops working.
CREATE TABLE sessions (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Patient profile. Health fields are typed in by the patient and never verified.
CREATE TABLE profiles (
  user_id         uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email_verified  boolean NOT NULL DEFAULT false,
  date_of_birth   text CHECK (date_of_birth ~ '^\d{4}-\d{2}-\d{2}$'),
  gender          text CHECK (gender IN ('female', 'male', 'other', 'prefer_not_to_say')),
  address         text NOT NULL DEFAULT '',
  avatar_file     text,
  avatar_type     text,
  blood_group     text CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  allergies       text NOT NULL DEFAULT '',
  health_notes    text NOT NULL DEFAULT '',
  updated_at      timestamptz
);

CREATE TABLE prescriptions (
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  image_file   text NOT NULL,
  image_type   text NOT NULL,
  doctor_name  text,
  issued_date  text CHECK (issued_date ~ '^\d{4}-\d{2}-\d{2}$'),
  notes        text,
  extraction   jsonb,            -- reader output; every value is reviewed by the patient
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX prescriptions_user ON prescriptions (user_id);

-- Strength, amount and instructions are exactly as the patient entered or
-- confirmed them. Carevia never generates dosage instructions.
CREATE TABLE medicines (
  id               uuid PRIMARY KEY,
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name             text NOT NULL,
  strength         text,
  form             text NOT NULL CHECK (form IN ('tablet', 'capsule', 'liquid', 'injection', 'drops', 'inhaler', 'cream', 'patch', 'other')),
  dose_amount      text,
  instructions     text,
  reason           text,
  prescribed_by    text,
  start_date       text CHECK (start_date ~ '^\d{4}-\d{2}-\d{2}$'),
  end_date         text CHECK (end_date ~ '^\d{4}-\d{2}-\d{2}$'),
  notes            text,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped')),
  source           text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'prescription')),
  prescription_id  uuid REFERENCES prescriptions (id) ON DELETE SET NULL,
  active_since     timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX medicines_user ON medicines (user_id);

CREATE TABLE schedules (
  id                  uuid PRIMARY KEY,
  user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  medicine_id         uuid NOT NULL UNIQUE REFERENCES medicines (id) ON DELETE CASCADE,
  type                text NOT NULL CHECK (type IN ('fixed', 'as_needed')),
  times               jsonb NOT NULL,   -- ["08:00", "20:00"]
  frequency           jsonb NOT NULL,   -- {"kind":"daily"} | {"kind":"weekdays","days":[1,3]} | {"kind":"interval","everyDays":2}
  start_date          text NOT NULL CHECK (start_date ~ '^\d{4}-\d{2}-\d{2}$'),
  end_date            text CHECK (end_date ~ '^\d{4}-\d{2}-\d{2}$'),
  due_window_minutes  integer NOT NULL CHECK (due_window_minutes BETWEEN 5 AND 720),
  active_from         timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX schedules_user ON schedules (user_id);

-- Only explicit records: "taken" is never set because a reminder was delivered.
-- No foreign key to medicines, so history survives when a medicine is deleted.
CREATE TABLE dose_log (
  user_id              uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dose_id              text NOT NULL,
  medicine_id          uuid NOT NULL,
  schedule_id          uuid,
  medicine_name        text NOT NULL,
  strength             text,
  dose_amount          text,
  scheduled_at         timestamptz NOT NULL,
  action               text NOT NULL CHECK (action IN ('taken', 'skipped')),
  recorded_at          timestamptz NOT NULL,
  recorded_by_role     text NOT NULL CHECK (recorded_by_role IN ('patient', 'caregiver')),
  recorded_by_user_id  uuid NOT NULL,
  recorded_by_name     text NOT NULL,
  PRIMARY KEY (user_id, dose_id)
);

CREATE TABLE care_links (
  id                 uuid PRIMARY KEY,
  patient_user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_name       text NOT NULL,
  caregiver_name     text NOT NULL,
  relationship       text,
  caregiver_email    text NOT NULL,
  caregiver_user_id  uuid REFERENCES users (id) ON DELETE CASCADE,
  invite_code        text,
  invite_expires_at  timestamptz NOT NULL,
  status             text NOT NULL CHECK (status IN ('pending', 'active', 'declined', 'revoked', 'left', 'cancelled', 'expired')),
  permissions        jsonb NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  accepted_at        timestamptz
);
CREATE UNIQUE INDEX care_links_code_unique ON care_links (invite_code) WHERE invite_code IS NOT NULL;
CREATE INDEX care_links_patient ON care_links (patient_user_id);
CREATE INDEX care_links_caregiver ON care_links (caregiver_user_id);

-- Access history the patient can always see.
CREATE TABLE care_events (
  id               uuid PRIMARY KEY,
  link_id          uuid NOT NULL REFERENCES care_links (id) ON DELETE CASCADE,
  patient_user_id  uuid NOT NULL,
  at               timestamptz NOT NULL DEFAULT now(),
  type             text NOT NULL CHECK (type IN ('invited', 'accepted', 'declined', 'permissions_changed', 'revoked', 'cancelled', 'left', 'dose_recorded')),
  description      text NOT NULL
);
CREATE INDEX care_events_link ON care_events (link_id, at DESC);

COMMIT;

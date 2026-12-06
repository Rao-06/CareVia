# Carevia Backend API

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

The REST API behind the Carevia mobile app and the Carevia admin dashboard. It stores each patient's medicines, schedules, dose records, prescriptions and caregiver links, decides every account's plan, and sends Carevia's emails.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Creating an administrator](#creating-an-administrator)
- [Connecting the mobile app](#connecting-the-mobile-app)
- [Email](#email)
- [Testing](#testing)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Security](#security)
- [Production deployment](#production-deployment)
- [Troubleshooting](#troubleshooting)

---

## Features

- **Accounts:** registration with an emailed 6-digit code, sign-in with JWT sessions, sign-out, and password reset with an emailed code.
- **"This wasn't me":** every password change (patients, caregivers and admins) emails a one-time link, valid for 7 days, that lets the owner set their own password and sign everyone else out.
- **Deleting your own account:** the account is closed straight away, and the owner has 10 days to change their mind by signing in again. After that the email, name, phone and password are cleared so the email can sign up again; records are kept.
- **Medication data:** medicines, schedules and dose records (taken / skipped). Each patient only ever reaches their own data.
- **Prescriptions:** private photo upload. **Premium** accounts can also have a photo read by AI: Claude or Google Gemini, chosen in `.env`. The patient reviews every result, and nothing is saved automatically.
- **Caregivers:** invite by code, or a caregiver signs up with the code as a caregiver account. The patient chooses exactly what each caregiver may see or do, and can remove access at any time. A caregiver who wants to stop helping asks first; the patient is emailed and approves or declines.
- **Plans:** Basic and Premium, decided only on the server. Admins can add extra Premium offers (e.g. Premium Yearly), and can turn plans off so every feature is free for everyone. Premium comes from an administrator approving a payment that was checked by hand. The server never takes payments itself.
- **Email (Brevo):** reports with a PDF attached, reminders at medicine times, password reset codes, caregiver invitations, payment decisions and a welcome email.
- **Admin API:** a separate set of routes with their own sessions for the admin dashboard. They never return medical records.

## Tech stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+, TypeScript |
| HTTP | Express 5, zod v4 validation |
| Database | PostgreSQL (`pg`); tests use PGlite (in-process PostgreSQL) |
| Auth | bcrypt password hashing, signed JWTs tied to session rows; HttpOnly cookie sessions for admins |
| AI | Anthropic Claude or Google Gemini (optional), for reading prescriptions |
| Email | Brevo transactional API (optional) |

## Requirements

- Node.js **20 or later**
- PostgreSQL (developed and tested against PostgreSQL 17)
- Optional: an Anthropic or Google Gemini API key (AI prescription reading) and a Brevo account (email)

## Getting started

### 1. Create the database (once)

Run these yourself with `psql`, or the same SQL in pgAdmin. Nobody else needs your `postgres` password.

1. Open `db/00-create-database.sql` and replace `CHANGE_ME` with a strong password for the app's database user.
2. Create the user and the database. You will be asked for the **postgres** password:

   ```powershell
   & "D:\PostgreSQL\17\bin\psql.exe" -U postgres -d postgres -f db/00-create-database.sql
   ```

3. Run the set-up files in order. You will be asked for the **carevia_app** password from step 1 each time:

   ```powershell
   $psql = "D:\PostgreSQL\17\bin\psql.exe"
   foreach ($f in "01-schema","02-admin","03-account-status","04-plans","05-subscriptions","06-plan-benefits","07-payment-requests","08-email","09-email-verification","10-caregiver-accounts","11-leave-requests-and-admin-reset","12-account-change-undo","13-plan-offers-and-free-mode","14-account-deletion-grace") {
     & $psql -U carevia_app -d carevia -f "db/$f.sql"
   }
   ```

4. Put `CHANGE_ME` back in `db/00-create-database.sql`, so the real password is never saved in Git.

Every file in `db/` is safe to run again. None of them deletes existing data.

| File | What it adds |
|---|---|
| `01-schema.sql` | Users, sessions, medicines, schedules, dose records, prescriptions, caregivers |
| `02-admin.sql` | Admin accounts, admin sessions, audit log |
| `03-account-status.sql` | Account status (active, deactivated, deleted). **The server will not start without it.** |
| `04-plans.sql` | Basic and Premium plans (Premium starts with no price) |
| `05-subscriptions.sql` | Subscriptions and verified payments |
| `06-plan-benefits.sql` | Plan benefits, edited on the dashboard's Plans page |
| `07-payment-requests.sql` | Payment requests sent from the app (transaction ID and receipt screenshot) |
| `08-email.sql` | Password reset codes, email preferences, sent-reminder log |
| `09-email-verification.sql` | Email verification codes for new accounts, and admin sign-in codes |
| `10-caregiver-accounts.sql` | Caregiver accounts, and medicines or prescription photos caregivers suggest |
| `11-leave-requests-and-admin-reset.sql` | Caregivers ask before they stop helping, and admins can reset a forgotten password by email |
| `12-account-change-undo.sql` | “This wasn’t me” links emailed after any password change |
| `13-plan-offers-and-free-mode.sql` | Extra Premium offers (e.g. Premium Yearly), and the switch that turns plans off so everything is free |
| `14-account-deletion-grace.sql` | Deleting your own account waits 10 days: signing in before then restores it, after it the email is free to sign up again |

If a newer file hasn't been run yet, the related features answer `503 database_update_needed` instead of failing.

### 2. Configure

```powershell
Copy-Item .env.example .env
```

Then fill in `.env` (see [Configuration](#configuration)).

### 3. Install and run

```powershell
npm install
npm run dev        # development: restarts when files change
```

Or for a production-style run:

```powershell
npm run build
npm start
```

When it starts, the server prints `API listening on port 4000`, whether AI reading is on (and with which service), and whether email (Brevo) is on. Check that it is running at <http://localhost:4000/health>.

## Configuration

All settings live in `backend/.env`, which is git-ignored. `.env.example` lists every option with an explanation. If a value is missing or wrong, the server stops at start-up and says which setting to fix.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | `postgres://carevia_app:<password>@localhost:5432/carevia` |
| `JWT_SECRET` | Yes | A long random value. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `PORT` | No | Default `4000` |
| `SESSION_DAYS` | No | How long a patient's sign-in lasts (default 30) |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | No | Where private photos are stored, and the largest photo accepted |
| `ANTHROPIC_API_KEY` | No | Turns on AI prescription reading with Claude. When it is set, prescription photos are sent to Anthropic. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | No | Turns on AI prescription reading with Google Gemini (default model `gemini-3.5-flash`). Photos are then sent to Google; see the privacy note below. |
| `AI_PROVIDER` | No | `claude` or `gemini`, when both keys are set. Empty: Claude if its key is set, otherwise Gemini. |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | No | Turns on email (see [Email](#email)) |
| `ADMIN_SESSION_HOURS`, `ADMIN_IDLE_MINUTES`, `ADMIN_COOKIE_SECURE` | No | Admin session limits and the HTTPS-only cookie |
| `PUBLIC_URL` | No | The address people open this server at, used for links in emails (the "This wasn't me" link). Empty: `http://localhost:PORT`, which only works on this computer. On a home network, use the computer's address, e.g. `http://192.168.1.20:4000`. |
| `NODE_ENV`, `TRUST_PROXY` | No | Production settings (see [Production deployment](#production-deployment)) |

> **Gemini privacy:** on Gemini's free tier, Google may use what is sent to improve its products, and people may review it. Prescriptions are health data, so use a paid (billing-enabled) Gemini project for real patients, and check Google's current Gemini API terms.

> **Never commit `.env` or `uploads/`.** Secrets belong only in `backend/.env`, never in `mobile/.env` or `web/.env.local`, because those values are built into code that anyone can read.

## Creating an administrator

There is no admin sign-up and no built-in admin account. Create the first one from the `backend` folder, after `npm install` and configuring `.env`:

```powershell
npm run admin:create -- --email you@example.com --name "Your Name"
```

You type the password (at least 12 characters) twice at a hidden prompt. Add `--role admin` to create an administrator without super-admin rights.

## Connecting the mobile app

In `mobile/.env`, set `EXPO_PUBLIC_API_URL` to an address your phone can reach, such as `http://192.168.1.20:4000`. Use your computer's local network IP, not `localhost`. Then restart `npx expo start`. Windows Firewall may ask you to allow Node.js on private networks.

If `EXPO_PUBLIC_API_URL` is empty, the app runs its on-device development preview instead.

## Email

Email is optional and uses [Brevo](https://www.brevo.com). The free plan sends up to 300 emails a day.

1. Create an API key under **SMTP & API → API Keys**.
2. Verify your sender address under **Senders**.
3. Set `BREVO_API_KEY` and `EMAIL_FROM` in `.env`, run `db/08-email.sql` and `db/09-email-verification.sql`, and restart the server.
   With email on, new accounts confirm their address with an emailed 6-digit code before they can be used, and admin sign-in asks for a code emailed to the admin after the password.

| Email | When it is sent |
|---|---|
| Report | The patient presses **Send email** on the Reports screen. The PDF made on the phone is attached. |
| Medicine reminder | At dose time, only if the patient turned on "Email me at medicine times". It is sent once per dose, only while the dose isn't marked. |
| Password reset code | The patient asks for one on the "Forgot password" screen. |
| Password changed | After a successful reset |
| Caregiver invitation | The patient invites a caregiver. The email includes the code. |
| Payment approved / rejected | An administrator decides a payment request. A rejection includes the reason. |
| Welcome | On sign-up |

Every email except the report is best-effort: if it can't be sent, the action itself still succeeds. Without email set up:

- The app's report email shows a clearly labelled demo.
- Password reset answers `501`.
- Reminder emails can't be turned on.

## Testing

```powershell
npm test           # API, admin, AI reader and whole-system checks against an in-process PostgreSQL (PGlite)
npm run typecheck  # TypeScript
```

The tests need no database, API key or email account: Claude, Gemini and email are replaced by local fakes, and nothing leaves the computer.

| File | What it checks |
|---|---|
| `test/api.test.ts` | The patient and caregiver API, route by route |
| `test/admin.test.ts` | The admin API: sessions, roles, plans, payments, audit log |
| `test/gemini-reader.test.ts` | The Gemini prescription reader |
| `test/system-flow.test.ts` | One whole journey: sign-up → medicines → caregiver joins and asks to leave → admin sets a price and approves a payment → AI reading → plans off → password change and "This wasn't me" → account deleted, restored, and finally deleted after 10 days. It ends with a validation sweep that sends bad input to every endpoint and expects a clean `4xx`, never a crash. |

To run a throwaway in-memory server with a test administrator, for example for the admin dashboard:

```powershell
$env:SEED_ADMIN_EMAIL="admin@example.com"; $env:SEED_ADMIN_PASSWORD="choose-a-local-password"; npx tsx test/serve-pglite.ts 4100
```

## API reference

Every route except `/health`, the sign-up, sign-in and password reset routes under `/auth`, and `/account/secure/:token` needs `Authorization: Bearer <token>`. Caregivers reach a patient's data only through `/care/caring/...`, and only the parts the patient allowed.

### Patient app

| Area | Routes |
|---|---|
| **Auth** | `POST /auth/register`, `POST /auth/verify-email` `{email, code}`, `POST /auth/verify-email/resend`, `POST /auth/invitation` `{code}` and `POST /auth/register-caregiver` (caregiver sign-up with an invitation code), `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| **Delete account** | `POST /auth/delete-account` `{password}` → `{deleted: true, deleteAfterDays: 10}`. Signs out every device and ends caregiver connections. Signing in with the right password within 10 days restores the account (the answer has `restored: true`). Signing up with the email during those days answers `409 account_being_deleted` with the date. Afterwards the server clears the email, name, phone and password (checked every hour). |
| **"This wasn't me"** | `GET/POST /account/secure/:token`: a small web page linked from every "password changed" email. It sets a new password, signs out every device and works once. |
| **Password reset** | `POST /auth/password-reset` `{email}` → `202`. The answer is the same for unknown emails. It emails a 6-digit code that is valid for 15 minutes and stored only as a hash, with at most 3 codes an hour per email. Answers `501` when email isn't set up. `POST /auth/password-reset/confirm` `{email, code, newPassword}` → `204`. Five wrong tries lock the code. A successful reset signs out every device. |
| **Profile** | `GET/PUT /profile`, `GET/PUT/DELETE /profile/avatar` |
| **Medicines** | `GET/POST /medicines`, `PUT/DELETE /medicines/:id`, `PATCH /medicines/:id/status` |
| **Schedules** | `GET /schedules`, `PUT/DELETE /medicines/:id/schedule` |
| **Dose records** | `GET /dose-log`, `PUT/DELETE /dose-log/:doseId` |
| **Plan** | `GET /plan` (read-only: plan, subscription status and end date, Premium features), `GET /plan/payment` (Carevia's Meezan Bank and Easypaisa accounts, and the latest request), `POST /plan/payment-requests` (multipart: `photo`, `method` = `bank_transfer` or `easypaisa`, `transactionId`, optional `planCode` for a Premium offer). Answers `409 plans_off` when an admin has turned plans off and `409 price_not_set` before a price is set. Only one request can be pending at a time (`409 request_pending`), a transaction ID can't be reused (`409 duplicate_transaction`), and at most 10 requests are accepted a day. Sending a request never changes the plan. |
| **Prescriptions** | `GET/POST /prescriptions`, `GET /prescriptions/:id/photo`, `POST /prescriptions/:id/read` (**Premium only**: Basic gets `403 premium_required`; at most 20 readings per account an hour, after which it answers `429` without calling the AI), `PUT /prescriptions/:id/extraction`, `PATCH /prescriptions/:id/candidates/:candidateId`, `DELETE /prescriptions/:id` |
| **Caregivers (patient)** | `GET/POST /care/links`, `PUT /care/links/:id/permissions`, `PUT /care/links/:id/details`, `POST /care/links/:id/revoke`, `POST /care/links/:id/leave/approve\|decline`, `GET /care/links/:id/events`, `GET /care/suggestions`, `POST /care/suggestions/:id/keep\|remove` |
| **Caregivers (caregiver)** | `GET /care/caring`, `POST /care/invites/preview\|accept\|decline`, `POST /care/caring/:id/leave` (asks the patient, `202`) and `/leave/cancel`, `GET /care/caring/:id/view`, `PUT/DELETE /care/caring/:id/doses/:doseId`, `POST /care/caring/:id/suggestions/medicine\|prescription` |
| **Report email** | `GET /reports/email` (`{configured}`), `POST /reports/email` `{to, consentForOther, title, period, text, pdfBase64?}`. Reports go only to the account's own email, or to another address with the patient's consent (`400 consent_required`), at most 10 a day. The email body is built from plain text on the server. The optional PDF must be under 5 MB and is checked to be a real PDF. Nothing is stored. |
| **Reminder emails** | `GET/PUT /email-preferences` `{doseReminders}`. Off unless the patient turns it on. |

### Admin dashboard (`/admin`)

Every admin route except sign-in requires an admin session. **No admin route returns medicines, schedules, dose records or prescriptions.**

| Area | Routes |
|---|---|
| **Auth** | `POST /admin/auth/login` (with email set up, a 6-digit code is emailed as a second step), `POST /admin/auth/logout`, `GET /admin/auth/me`, `POST /admin/auth/password-reset` and `/password-reset/confirm` (forgotten password, by email) |
| **Dashboard** | `GET /admin/dashboard` |
| **Users** | `GET /admin/users`, `GET/PATCH /admin/users/:id`, `GET /admin/users/:id/caregivers`, `POST /admin/users/:id/deactivate`, `POST /admin/users/:id/reactivate`, `DELETE /admin/users/:id` (super admin; soft delete) |
| **Plans** | `GET /admin/plans`, `POST /admin/plans` (super admin: add a Premium offer, at most 6), `PATCH /admin/plans/:code` (super admin: name, description, benefits, price, show/hide; running subscriptions are never changed), `DELETE /admin/plans/:code` (only an offer nobody asked to pay for; Basic and the main Premium plan stay), `PUT /admin/plans/settings` `{plansEnabled}` (off: every feature is free for everyone and nothing can be bought) |
| **Subscriptions** | `GET /admin/subscriptions`, `GET /admin/subscriptions/:userId`, `POST /admin/subscriptions/:userId/extend`, `POST /admin/subscriptions/:userId/cancel` |
| **Payments** | `GET /admin/payments`, `POST /admin/payments/:id/void` (super admin) |
| **Payment requests** | `GET /admin/payment-requests?status=pending\|approved\|rejected`, `GET /admin/payment-requests/:id/screenshot`, `POST /admin/payment-requests/:id/approve` `{days, amountMinor, paidOn, note?}`, `POST /admin/payment-requests/:id/reject` `{reason}` |
| **Sales & caregivers** | `GET /admin/sales`, `GET /admin/caregivers/overview`, `GET /admin/caregivers` |
| **Reports** | `GET /admin/reports/:kind`, `GET /admin/reports/:kind/export` (CSV, audited); `kind` is `users`, `subscriptions`, `sales`, `caregivers` or `platform` |
| **Audit log** | `GET /admin/audit-log` (super admin): every important admin action, newest first |
| **Own account** | `PATCH /admin/account/profile`, `POST /admin/account/password`, `GET /admin/account/sessions`, `POST /admin/account/sessions/revoke-others` |
| **System** | `GET /admin/system`: set-up facts for the Settings page (never secrets) |

## Project structure

```
backend/
├── db/                    SQL set-up files, run in order (00–08), safe to re-run
├── src/
│   ├── server.ts          Start-up: config check, database, email scheduler, shutdown
│   ├── app.ts             Express app: middleware and route mounting
│   ├── config.ts          .env validation (zod)
│   ├── db.ts              PostgreSQL pool
│   ├── email.ts           Brevo mailer and branded email layout
│   ├── reminder-emails.ts Email preferences and the once-a-minute reminder check
│   ├── uploads.ts         Private photo storage with image checks
│   ├── routes/            Patient routes: auth, profile, medicines, schedules, prescriptions, care, plan, reports
│   ├── admin/             Admin routes, sessions, audit log, plan rules
│   ├── domain/            Dose, plan and payment logic, time zones
│   ├── http/              Auth middleware, errors, rate limits, request schemas
│   ├── ai/                Prescription readers (Claude, Gemini) and the provider choice
│   └── scripts/           create-admin
└── test/                  End-to-end API and admin tests (PGlite)
```

## Security

- **Passwords** are hashed with bcrypt and never stored or logged in plain text.
- **Sessions:** patient tokens are signed JWTs tied to a session row, and signing out revokes the session. A password reset revokes every session.
- **Password changes** email the owner a one-time "This wasn't me" link. Only a SHA-256 hash of the link is stored.
- **Isolation:** each patient reaches only their own data. Caregivers see only what the patient allowed.
- **Admin separation:** admins live in their own table (`admin_users`) with their own sessions, which use an HttpOnly, `SameSite=Strict` cookie holding a random token (only its hash is stored). A session ends after 8 hours, after 30 idle minutes, on sign-out, or when the admin is disabled. A patient token never works on `/admin`, and an admin cookie never works on patient routes.
- **CSRF:** admin requests that change something must send `X-Carevia-Admin: 1`.
- **Audit log:** admin sign-ins (successful and failed), sign-outs and important actions are written to `admin_audit_log`. The database refuses to update or delete its rows.
- **Plans are enforced on the server.** Premium means an active subscription whose end date is in the future, decided in one place (`src/admin/plans.ts`). Changing the app cannot unlock Premium. Only an administrator turning plans off makes features free.
- **Payments:** payments and subscription history cannot be edited or deleted (database triggers). A mistaken payment is voided, with a reason. Revenue counts verified payments only.
- **Rate limits:** sign-in and password reset are limited by IP, reset codes by email, and AI reading by account. The limits are kept in memory, so they reset on restart and are not shared between servers.
- **Uploads** get random file names, are checked to be real JPEG/PNG/WebP images, and are served only to their owner, never cached.
- **Errors** never expose internal details.
- **Medical privacy:** admin routes never read or return medicines, prescriptions, schedules, dose records or health notes.

## Production deployment

1. Run `npm ci` and `npm run build`, then run `npm start` (which starts `dist/src/server.js`) under a process manager such as systemd or pm2, with `backend/.env` filled in.
2. Set `NODE_ENV=production`. This makes the admin cookie HTTPS-only.
3. Serve over **HTTPS** behind a reverse proxy. `web/deploy/nginx.conf.example` serves the admin dashboard and forwards `/api`. Then set `TRUST_PROXY=loopback` (or the proxy's address) so rate limits and the audit log see real visitor addresses. Never use `TRUST_PROXY=true`.
4. In the dashboard, check **Settings → System information**: every database set-up file should show as done, and "HTTPS-only cookie" should be **On**.

Plain HTTP is only for your own network while developing.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Server stops at start-up naming a setting | Fix that value in `backend/.env` |
| Server refuses to start: account status missing | Run `db/03-account-status.sql` |
| `503 database_update_needed` | Run the newest `db/` files you haven't run yet |
| `503 email_not_configured` / password reset `501` | Set `BREVO_API_KEY` and `EMAIL_FROM`, then restart |
| Phone can't reach the API | Use the computer's LAN IP in `mobile/.env`, and allow Node.js through Windows Firewall |
| Brevo rejects the sender | Verify `EMAIL_FROM` under **Senders** in Brevo |

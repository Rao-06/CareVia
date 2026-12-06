# Carevia Admin Dashboard

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)

The administration portal for Carevia. Authorised administrators use it to:

- manage user accounts, Basic/Premium subscriptions and payment requests
- see caregiver connections
- read **aggregated** statistics, sales figures and reports

Patients and caregivers use the [mobile app](../mobile). Both talk to the same [Express + PostgreSQL backend](../backend).

> **No medical data, ever.** The dashboard cannot show prescriptions, medicines, schedules, dose records or AI-read data, because the admin API never returns them.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Development conventions](#development-conventions)
- [Production deployment](#production-deployment)
- [Portal rules](#portal-rules)
- [Module status](#module-status)

---

## Features

| Page | What it does |
|---|---|
| **Dashboard** | Account, plan, subscription, sales and caregiver figures from real data, with a date-range filter and charts. Each chart has a table view. |
| **Analytics** | Registration, plan and connection trends over time |
| **Users** | All, Basic and Premium lists with server-side search, filters, sorting and paging. Admins can open a user's details, edit them, and deactivate or reactivate the account. A super admin can also soft delete it. |
| **Caregivers** | Caregiver accounts, active connections and invitations, without sharing settings or activity |
| **Plans** | Basic, Premium and any extra Premium offers side by side. Super admins add, edit, hide and delete offers (an offer someone asked to pay for can only be hidden), and edit the name, description, benefits and price, with confirmation. A **Plans on/off** switch makes every feature free for everyone: the plan pages, plan columns, plan filters, sales and subscription sections and charts are then hidden across the portal. |
| **Payment requests** | Payments sent from the app: check the transaction ID and receipt screenshot, then approve (extends Premium and emails the patient) or reject with a reason |
| **Subscriptions** | Record a manually checked payment, add complimentary days with a reason, cancel, void a payment (super admin only), and see each user's payment history |
| **Sales and revenue** | Revenue from verified payments only, new sales vs renewals, cancellations, voided payments and the payment-method split |
| **Reports** | User, subscription, sales, caregiver and platform reports. Each can be downloaded as CSV (formula-safe, audited) or printed / saved as PDF. |
| **Audit log** | Every important admin action (sign-ins, user changes, plan and payment decisions, password resets), with filters. Super admins only. |
| **Settings** | Your profile, password and sessions, dashboard preferences, and system information (never secrets) |

## Tech stack

| | |
|---|---|
| Framework | React 19, TypeScript, Vite 8 |
| Routing | React Router 8 (pages load on demand) |
| Styling | Tailwind CSS 4 with Carevia brand tokens, self-hosted font |
| Icons and charts | Lucide, Recharts (validated, colour-blind-safe palette) |

## Getting started

### Requirements

- Node.js **22.22 or later**
- The Carevia backend running (see [`backend/README.md`](../backend/README.md)), with `db/02-admin.sql` run and an administrator created (`npm run admin:create`)

### Install and run

From `web/`:

```powershell
npm ci                               # installs the exact versions in package-lock.json
Copy-Item .env.example .env.local    # optional: the defaults already work
npm run dev                          # http://localhost:5173
```

Sign in at <http://localhost:5173/login>. A forgotten admin password is reset at <http://localhost:5173/forgot-password> (by email; there is deliberately no link on the sign-in page). **Settings → System information** shows whether the backend is connected.

| Command | Purpose |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` | TypeScript checks (app and Vite config) |
| `npm run build` | Type-checks, then builds for production into `dist/` |
| `npm run preview` | Serves the production build locally on port 4173, with the same security headers and `/api` forwarding |

### Try it without PostgreSQL

From `../backend`, start a throwaway in-memory backend with a test administrator:

```powershell
$env:SEED_ADMIN_EMAIL="admin@example.com"; $env:SEED_ADMIN_PASSWORD="choose-a-local-password"; npx tsx test/serve-pglite.ts 4100
```

Then start the dashboard against it:

```powershell
$env:API_PROXY_TARGET="http://127.0.0.1:4100"; npm run dev
```

Its data disappears when it stops.

### Environment

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | Where the browser sends API requests. Keep `/api`. |
| `API_PROXY_TARGET` | `http://localhost:4000` | Development only: the backend that `/api` is forwarded to. It is never sent to the browser. |

> Every `VITE_` variable is built into the browser code and can be read by anyone. **Never put secrets in `web/.env.local`.** They belong in `backend/.env` only.

## Architecture

```
Browser ──/api/...──▶ Vite dev server (5173) ──strips /api──▶ Express backend (4000) ──▶ PostgreSQL
```

- The browser only ever calls its own address at `/api/...`. Vite forwards those calls to the backend, so the backend needs no CORS changes in development.
- The browser never talks to PostgreSQL and never holds secrets.
- Admins sign in with their own accounts. The backend sets an HttpOnly session cookie, which this code never sees. A patient's mobile sign-in never grants admin access.
- Every request sends `X-Carevia-Admin: 1`. The backend refuses admin changes without it (CSRF protection).
- In production, a web server forwards `/api` in the same way, over HTTPS (see [Production deployment](#production-deployment)).

## Project structure

```
web/
├── index.html             Page shell; loads src/main.tsx
├── vite.config.ts         Dev server, /api forwarding, security headers, "@/" alias
├── .env.example           Non-secret settings template (copy to .env.local)
├── deploy/                nginx.conf.example for production
├── public/                Static files (favicon)
└── src/
    ├── main.tsx           Entry point
    ├── App.tsx            Error boundary, toasts and admin session around the router
    ├── config/            API base URL, navigation, chart theme
    ├── routes/            Route table and protected-route guards
    ├── layouts/           Dashboard shell (sidebar, top bar) and auth layout
    ├── features/          Per-area API calls, hooks and types
    ├── services/api/      The single HTTP client (apiRequest)
    ├── hooks/             Shared hooks: data loading, filters, sidebar state
    ├── types/             Types matching backend responses
    ├── utils/             Dates and ranges, number formatting, CSV
    ├── styles/            Tailwind and Carevia brand tokens
    ├── components/
    │   ├── ui/            Design system: Button, Card, Input, Select, Modal, Badge, StatCard…
    │   ├── feedback/      Loading, empty and error states, toasts
    │   ├── sidebar/       Sidebar and mobile drawer
    │   ├── header/        Top bar, breadcrumbs, profile menu
    │   ├── charts/        Chart wrappers in Carevia style
    │   ├── tables/        Data table, pagination, sorting
    │   └── filters/       Date-range and filter bar
    └── pages/             One folder per screen: dashboard, analytics, users, caregivers,
                           plans, payment-requests, subscriptions, sales, reports, settings, auth
```

In development, <http://localhost:5173/design-system> shows every UI component.

## Development conventions

- **Imports** use `@/…`, which maps to `src/`. Call the backend only through `src/services/api` (`apiRequest`).
- **Page data:** load it with `useApiResource`, and show `LoadingState`, `ErrorState` or `EmptyState` from `@/components/feedback`.
- **Page headers:** each page renders `<PageHeader {...usePageMeta()} />`. Titles and breadcrumbs come from `src/config/navigation.ts`.
- **Roles:** `useCurrentAdmin()` gives the signed-in admin. Hiding something by role is for convenience only, because **the backend enforces roles**.
- **UI building blocks:** use `@/components/ui` and `@/components/tables`, and colour tokens (`bg-primary`, `text-ink-secondary`), never raw hex.
- **Destructive actions** go through `ConfirmDialog`. Deleting an account also uses `requireText`.
- **Statuses** are always shown as an icon and a word (`PlanBadge`, `AccountStatusBadge`, `SubscriptionStatusBadge`), never as colour alone.
- **Unknown figures** are `null` and show "Not available", never 0. Demo figures set `demo` on `StatCard`.
- **Charts** take colours from `@/config/chart-theme` in a fixed order, with one y-axis per chart, a legend and a table view.
- **Dates for filters** are `{ from, to }` calendar dates from `@/utils/date-range`. Display formatting comes from `@/utils/format`.

## Production deployment

```powershell
npm ci
npm run build     # writes dist/ (source maps are made but not linked; don't upload *.map)
npm run preview   # optional local check at http://localhost:4173
```

Serve `dist/` from a web server that also forwards `/api/` to the backend, over **HTTPS**. [`deploy/nginx.conf.example`](deploy/nginx.conf.example) is a complete example. It sets up:

- HTTPS
- the `/api` forwarding
- the security headers (the same ones `npm run preview` sends)
- long caching for hashed files
- the page fallback for dashboard addresses

On the backend, set `NODE_ENV=production` and `TRUST_PROXY=loopback` (see the "Production deployment" section of [`backend/README.md`](../backend/README.md)).

## Portal rules

- **No medical data.** The admin API never returns prescription images or contents, medicine names or dosages, schedules, dose records, health notes or AI-read data.
- **What admins see:** account details, plans and subscriptions, account status, caregiver connections (names, relationship, status, dates) and aggregated statistics.
- **The backend checks every permission.** Hiding a button is never the security control.
- **No invented numbers:** revenue comes only from verified payment records, data the backend doesn't record is shown as unavailable, and demo data is always labelled.
- **Audited actions:** deactivating, deleting and changing plans need confirmation and are written to the audit log.

## Module status

| # | Module | Status |
|---|---|---|
| 1 | Repository audit and web foundation | ✅ Done |
| 2 | Design system (tokens, font, validated chart palette, components, dev gallery) | ✅ Done |
| 3 | Sidebar, header and dashboard layout | ✅ Done |
| 4 | Admin authentication and authorisation (cookie sessions, roles, CSRF, audit log) | ✅ Done |
| 5 | Main dashboard | ✅ Done |
| 6 | User management | ✅ Done |
| 7 | User details and caregiver connections | ✅ Done |
| 8 | Basic/Premium plan management | ✅ Done |
| 9 | Subscription management | ✅ Done |
| 10 | Sales and revenue analytics | ✅ Done |
| 11 | Caregiver overview | ✅ Done |
| 12 | Reports and analytics | ✅ Done |
| 13 | Audit log page | ✅ Done |
| 14 | Settings | ✅ Done |
| 15 | Production set-up (code splitting, security headers, CSP, Nginx example) | ✅ Done |
| 16 | Testing and refinement, plus payment requests | ✅ Done |
| 17 | Premium offers, plans on/off, admin forgot password | ✅ Done |

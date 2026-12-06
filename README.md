# Carevia: Your Personal Digital Care Companion

![Expo](https://img.shields.io/badge/Mobile-Expo%20SDK%2058-000020?logo=expo&logoColor=white)
![Node.js](https://img.shields.io/badge/API-Node.js%20%2B%20Express-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/Admin-React%20%2B%20Vite-61DAFB?logo=react&logoColor=black)

Carevia is a medication management platform for patients. It helps them:

- keep their medicines and prescriptions in one place, with AI-assisted prescription reading that the patient always reviews
- follow their schedules, with reminders that can be marked taken or skipped right from the notification
- see their history and make reports as PDF or email
- let a caregiver follow along, on terms the patient controls
- stay in control of their account: a "This wasn't me" link after every password change, and 10 days to change their mind after deleting it

> Carevia gives no medical advice. Every time, dose and instruction comes from the patient's own prescription.

## Repository

| Folder | What it is | Stack |
|---|---|---|
| [`mobile/`](mobile/) | The patient and caregiver app | React Native, Expo SDK 58, TypeScript, Expo Router |
| [`backend/`](backend/) | The REST API, plans, AI reading and email | Node.js, Express 5, PostgreSQL, JWT |
| [`web/`](web/) | The admin dashboard | React 19, Vite 8, Tailwind CSS 4, Recharts |

```
 Mobile app ─┐
             ├──▶ Backend API (Express) ──▶ PostgreSQL
 Admin web ──┘          │
                        ├──▶ Claude or Google Gemini (optional: prescription reading)
                        └──▶ Brevo (optional: email)
```

## Quick start

1. **Backend:** follow [`backend/README.md`](backend/README.md) to create the database, fill in `backend/.env`, and run `npm run dev`.
2. **Admin dashboard:** create an administrator (`npm run admin:create` in `backend/`). Then, in `web/`, run `npm ci` and `npm run dev`, and open <http://localhost:5173>. See [`web/README.md`](web/README.md).
3. **Mobile app:** in `mobile/`:
   1. Run `npm install`.
   2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to your backend's LAN address. Leave it empty to try the on-device preview.
   3. Run `npx expo run:android`.

   See [`mobile/README.md`](mobile/README.md).

## Quality checks

| Project | Commands |
|---|---|
| `mobile/` | `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:contract` |
| `backend/` | `npm run typecheck`, `npm test` (includes a whole-system flow and a validation sweep of every endpoint) |
| `web/` | `npm run typecheck`, `npm run build` |

[`mobile/docs/QA.md`](mobile/docs/QA.md) has the QA plan and shows how each healthcare and privacy rule is enforced.

## Security at a glance

- **Server-side plans:** plans and Premium features are enforced on the server, so changing the app cannot unlock them. Only an administrator can turn plans off to make everything free.
- **No medical data for admins:** administrators never see medical records.
- **AI results are reviewed:** they are never saved automatically.
- **No secrets in the repository:** `.env` files, uploaded photos and `node_modules` are never committed. Secrets live only in `backend/.env`.

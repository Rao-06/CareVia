# Carevia — Your Personal Digital Care Companion

A patient-facing medication management app: medicines and prescriptions (with AI-assisted reading that the patient always reviews), medication schedules and reminders, taken / skipped / missed tracking, medication history, and caregiver support that the patient controls.

| Folder | What it is |
|---|---|
| [`mobile/`](mobile/) | The app — React Native, Expo SDK 58, TypeScript, Expo Router |
| [`backend/`](backend/) | The API — Node.js, Express, PostgreSQL, JWT sign-in |

## Getting started

- **Backend:** follow [`backend/README.md`](backend/README.md) to create the database, fill in `backend/.env` and run `npm run dev`.
- **App:** in `mobile/`, run `npm install`, copy `.env.example` to `.env`, set `EXPO_PUBLIC_API_URL` to your backend's address (or leave it empty to try the on-device preview), then `npx expo start`. A development build is needed for secure sign-in storage (`npx expo run:android`).

## Checks

- `mobile/`: `npx tsc --noEmit`, `npx expo lint`, `npm test`, `npm run test:contract`
- `backend/`: `npm run typecheck`, `npm test`

See [`mobile/docs/QA.md`](mobile/docs/QA.md) for the QA plan and how each healthcare and privacy rule is enforced.

Secrets (`.env`), uploaded photos and `node_modules` are never committed.

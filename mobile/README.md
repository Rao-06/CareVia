# Carevia Mobile App

![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white)

**Carevia: your personal digital care companion.** Carevia helps patients keep track of their medicines: what to take, when to take it, and what they have already taken. It also keeps their prescriptions in one place and lets a trusted caregiver follow along.

> **Carevia gives no medical advice.** It never changes a dose or decides when a medicine should be taken. Every time, dose and instruction comes from the patient's own prescription.

---

## Contents

- [Features](#features)
- [Plans](#plans)
- [Getting started](#getting-started)
- [Running modes](#running-modes)
- [Feature details](#feature-details)
- [Quality checks](#quality-checks)
- [Project structure](#project-structure)
- [Privacy and safety](#privacy-and-safety)
- [Known limitations](#known-limitations)

---

## Features

| Area | What the patient can do |
|---|---|
| **Medicines** | Add, edit, stop, resume and delete medicines, with course length ("Day 3 of 7") and end dates |
| **Schedules** | Times grouped into Morning, Afternoon, Evening and Night, with suggested times or any custom time. A schedule can run every day, on some days, or every few days, with a review step before saving. |
| **Reminders** | Phone notifications with **Taken** and **Skip** buttons, an optional **ringing alarm** (alarm volume, rings until answered, Android app), an optional second reminder, and medicine names hidden on the lock screen by default. Reminder emails are optional. |
| **Doses** | Mark a dose taken or skipped, undo, or "I took it late". A dose counts as missed only after its window (30 minutes to 4 hours). |
| **Prescriptions** | Take a photo or choose one from the gallery. It is stored privately, and the patient can view or delete it at any time. |
| **Caregivers** | Invite by code, choose what each caregiver can see, view their access history, and remove access. A caregiver can have their own caregiver account; to stop helping they ask, and the patient approves or keeps them. Caregiver accounts don't see plans. |
| **History** | Taken, skipped and missed doses for any period, with a shareable summary |
| **Reports** | Five reports for up to a year. Each is previewed in the app, then saved or shared as a PDF, or emailed with the PDF attached. |
| **Account** | Secure sign-in with an emailed code at sign-up, a forgotten password reset with an emailed code, and **Delete account** in Profile (10 days to change your mind) |

## Plans

| | Basic | Premium |
|---|---|---|
| Medicines, schedules, reminders, history, reports, caregivers | ✅ | ✅ |
| AI prescription reading | — | ✅ |
| Demo call reminder | — | ✅ |

- **Plans can be turned off:** when an administrator turns plans off, every feature is free for everyone and the app hides the plan sections, Premium badges and upgrade prompts.
- **Premium offers:** besides Premium, administrators can add offers such as Premium Yearly. The Plans screen shows one card per offer.
- **The server decides the plan** (`GET /plan`). The app only shows what the plan allows, and every Premium-only action is checked again on the server, so changing the app cannot unlock Premium.
- **Paying for Premium:** Profile → Your plan → **Plans** → **Get Premium** shows Carevia's Meezan Bank and Easypaisa accounts. The patient pays from their own bank or Easypaisa app, then enters the transaction ID and adds a screenshot of the receipt. An administrator checks it and approves it (Premium is extended) or rejects it with a reason. **The app never takes money itself.**
- **Upgrade prompt:** on Basic, each Premium-only action shows an **Upgrade** button that explains what Premium adds, its price and how to pay.

## Getting started

### Requirements

- Node.js **20 or later**
- An Android phone (recommended) or emulator
- A **development build** of the app. Expo Go can't be used, because it can't load `expo-secure-store`, which keeps the sign-in session.

### Install and run

```bash
cd mobile
npm install
cp .env.example .env        # then set EXPO_PUBLIC_API_URL (see below)
npx expo run:android        # builds and installs the development build (first time, or after native changes)
npx expo start              # later runs: start the bundler and open the installed app
```

Build the development build again whenever native packages change (for example, after `expo-print` and `expo-sharing` were added for PDF reports).

> **Tip (Windows):** set `GRADLE_USER_HOME` to a folder on a drive with plenty of space, because the first Android build downloads about 1–2 GB.

## Running modes

| Mode | How | What you get |
|---|---|---|
| **Development preview** | Leave `EXPO_PUBLIC_API_URL` empty | All data is kept in memory on the phone and lost when the app closes. Screens say "preview", and AI reading uses clearly labelled sample results. To try Premium: Profile → Your plan → Plans → **Demo: use Premium**. |
| **With the Carevia backend** | `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:4000`, then `npx expo start --clear` | Real accounts and data in PostgreSQL. Premium is given by an administrator in the admin dashboard (`web/`). |

Use your computer's local network IP, not `localhost`, because the phone must be able to reach it. See [`backend/README.md`](../backend/README.md) to start the server.

> **No secrets in `mobile/.env`.** `EXPO_PUBLIC_` values are built into the app, and anyone who has the app can read them. The AI key, JWT secret, database password and email key belong in `backend/.env` only.

## Feature details

### Reminders

- **Phone notifications:** Carevia schedules local notifications on the phone 7 days ahead, and plans them again whenever a schedule, medicine or dose changes.
- **Taken and Skip buttons:** each dose reminder has **Taken** and **Skip** buttons. Pressing one opens Carevia, records the choice and clears the notification. A dose that was already marked in the app is left as it is.
- **Alarm sound (optional, off by default):** turn on "Alarm sound" on the Reminders screen.
  - **In the Carevia app on Android** (development or release build), medicine times use Carevia's own alarm (`modules/carevia-alarm`, Android `AlarmManager`). It rings at the phone's **alarm volume**, **keeps ringing until you press Taken, Skip or Stop** (at most 10 minutes), wakes the screen and shows on the lock screen. Alarms are set again after the phone restarts. Taken and Skip open Carevia and record the dose; Stop only silences it.
  - **In Expo Go and on iOS** the native alarm isn't available, so normal reminders are used (stay in the list until answered with Taken, Skip or a tap).

  **Send a test reminder** rings a test alarm after about 5 seconds when the switch is on.
- **Settings:** the switches on the Reminders screen are saved in the phone's secure store, per account, and kept after a restart.
- **Reminder emails (optional):** turn on "Email me at medicine times" on the Reminders screen. Carevia's server then emails the patient when a dose is due and not yet marked, even when the phone is off. It needs the backend with email set up.
- **Checking a phone:** some phones hold back notifications from closed apps to save battery. Use **Send a test reminder** on the Reminders screen to check. If something fails, the screen shows the reason.
- **Exact timing on Android** needs the "Alarms & reminders" permission, which only a development or release build declares.

### AI prescription reading (Premium)

1. After a prescription photo is saved, Carevia asks: *"Would you like Carevia to extract medicine information from this prescription?"* Nothing is sent to the AI service if the patient chooses **No**.
2. Carevia's server sends the photo to the AI service, which extracts only the text written on it.
3. Every medicine found is shown on a **review screen**, where the patient can correct any field, remove a wrong entry (and put it back), or add one that was missed.
4. After confirming a medicine, the patient chooses its times. The prescription's wording (e.g. "1 in the morning, 1 at night") is shown for reference, but Carevia never sets the times itself.
5. **Nothing is added until the patient confirms it.**

Basic accounts can still save and view prescriptions, and see a clear message that reading is a Premium feature.

### Reports

- **Made on the phone** from the signed-in patient's own records, for any dates up to 366 days. There are five reports: Taken / Skipped / Missed Summary, Adherence, Activity, Prescription Records, and Selected Date Range.
- **Save or share as PDF:** the app makes an A4 PDF on the phone (`expo-print`) and opens the share sheet (`expo-sharing`), so the patient can save it to Files or Drive, print it, or send it with their own apps.
- **Send email:** when the backend has email set up, the report is emailed **with the PDF attached**. It goes to the patient's own email by default. Another address needs the patient to tick a consent box first, because the report holds health information. Without email set up, the app shows a clearly labelled demo ("Demo: no email was sent").
- **Records only:** the report says "marked as taken", counts a dose as missed only after its window, and gives no scores or advice. Sample reports carry a "SAMPLE REPORT" banner.

### Forgot password

On the sign-in screen, **Forgot password** sends a 6-digit code to the account's email. The patient enters the code and a new password. Afterwards, every device is signed out and a "password changed" email is sent. The code is valid for 15 minutes, and 5 wrong tries lock it.

The "password changed" email has a **This wasn't me** button. It opens a page where the owner sets their own password, which signs out everyone else. The link works once, for 7 days.

### Delete account

Profile → **Delete account** asks for the password and confirms once more. The account is closed and signed out on every device, and caregivers lose access. **Signing in again within 10 days restores it.** After that it is deleted, and the same email can sign up again as a new account.

### Demo call reminder (Premium)

- **Simulated:** it is a call screen inside the app, labelled "DEMO · SIMULATED CALL". **No phone call is ever made.**
- **Turning it on:** it is off by default. Turn it on in Profile → Reminders → Call reminders, or use **Try a demo call**.
- **When it appears:** when a dose reminder arrives while Carevia is open, or when the patient taps the reminder. It cannot ring the phone while the app is closed.
- **What it does:** answering reads back the patient's own medicine details. **It never marks a dose as taken.**
- **Real calls later:** `src/features/call-reminder/logic/call-reminder.ts` describes how a server-side calling service could replace the demo.

## Quality checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | TypeScript types |
| `npm run lint` | ESLint, including React Compiler rules |
| `npm test` | 15 logic test files: validation, medicines, course length, schedules, time of day, reminders, call reminder, plan, prescriptions, dashboard, history, reports, report email and caregivers |
| `npm run test:contract` | Starts the backend with an in-process PostgreSQL and runs the app's real API services against it. Nothing leaves the computer. |
| `npx expo export --platform android` | Checks that the Android bundle builds |

[`docs/QA.md`](docs/QA.md) contains:

- the manual test plan for real phones
- where each healthcare and privacy rule is enforced
- the security review
- the requirements checklist
- the known limitations

## Project structure

```
mobile/
├── src/
│   ├── app/                 Routes (Expo Router): (auth) = signed out, (app) = signed in
│   ├── components/ui/       Shared UI: buttons, cards, fields, modals, switches
│   ├── features/
│   │   ├── auth/            Sign-in, registration, password reset, secure session
│   │   ├── dashboard/       Today's doses and the week view
│   │   ├── medicines/       Medicines and course length
│   │   ├── schedules/       Schedules, time-of-day picker, dose rules
│   │   ├── reminders/       Notifications, Taken/Skip buttons, reminder emails
│   │   ├── call-reminder/   Premium demo call (simulated call screen)
│   │   ├── prescriptions/   Photos, AI reading and the review screens
│   │   ├── caregivers/      Invites, permissions, caring for someone
│   │   ├── history/         Dose history, date ranges and summaries
│   │   ├── reports/         Reports, PDF and email
│   │   ├── plan/            Plans, payment requests, upgrade prompt
│   │   └── profile/         Profile and the patient's records
│   ├── services/api.ts      HTTP client for the backend
│   └── theme/               Colours, spacing, typography
├── tests/                   Logic and contract tests (plain Node, no test runner needed)
└── docs/QA.md               Test plan, rules and known limitations
```

Each feature picks its data service in `services/index.ts`: the backend when `EXPO_PUBLIC_API_URL` is set, otherwise the in-memory preview.

## Privacy and safety

- **Records come only from the patient.** A dose is recorded only when the patient, or a caregiver they allowed, presses **Taken** or **Skip**, in the app or on a reminder. The demo call never records anything.
- **Lock screen privacy:** reminders hide medicine names unless the patient turns names on.
- **Private photos:** prescription photos are served only to their owner. Administrators cannot see medical records or photos.
- **AI results are always reviewed** and never saved automatically.
- **No false claims:** demo features say they are demos. The app never claims to make calls, never claims that payments go through it, and only says an email was sent when the server actually sent it.
- **Server-side limits:** Premium checks and the hourly limit on AI readings (20 per account) are enforced by the server, not the app.

## Known limitations

See [`docs/QA.md`](docs/QA.md), section 5. The main ones:

- There is no offline copy of the data.
- Reminder settings are kept per phone, not synced between phones.
- Pressing **Taken** or **Skip** on a reminder opens the app to record the choice.
- The demo call cannot ring while the app is closed.
- The web preview is not supported, because the glass effect library needs an API that React Native Web doesn't have.

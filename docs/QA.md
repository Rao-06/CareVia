# Carevia: Integration and Quality Assurance

This document covers what is tested automatically, how each healthcare and privacy rule is enforced, and the manual test plan to run on phones before a release.

> **Status (28 November 2026):** all automated checks below pass. The manual device tests in section 4 have **not been run yet**. Fill in the *Result* column as you run them.

---

## 1. How to run the checks

From `mobile/`:

| Command | What it checks |
|---|---|
| `npx tsc --noEmit` | TypeScript types across the app |
| `npx expo lint` | Lint rules, including React Compiler rules |
| `npm test` | 8 logic test files (validation, dashboard, medicines, prescriptions, schedules, reminders, history, caregivers), using the on-device preview services |
| `npm run test:contract` | Starts the backend from `../backend` with an in-process PostgreSQL, then runs the app's real API services against it. Nothing leaves the computer. |
| `npx expo-doctor` | Expo dependency and config health |
| `npx expo export --platform android` | The app bundles for Android |

From `backend/`:

| Command | What it checks |
|---|---|
| `npm run typecheck` / `npm run build` | Server types and production build |
| `npm test` | 12 end-to-end API checks on PostgreSQL (PGlite) using `db/01-schema.sql`, the same schema as production |

### Last automated run: all passed

| Check | Result |
|---|---|
| Mobile typecheck, lint | 0 errors, 0 warnings |
| Mobile logic tests | 8 of 8 files passed |
| App↔server contract | Passed |
| Backend API tests | 12 of 12 passed |
| Backend typecheck and build | Passed |
| expo-doctor | 20/20 |
| Android bundle | Built (3.6 MB) |
| `npm audit` (production dependencies) | Backend: 0 vulnerabilities. Mobile: 3 moderate, all one `minimatch` issue inside Expo's build-time fingerprint tool. The only offered fix downgrades Expo by six major versions, so it is not applied. Re-check after Expo updates. |

**Not covered automatically:** UI rendering and navigation on a device, real notifications, the camera and photo picker, the secure store on a real phone, and the AI reader calling Claude. The reader's output cleaning is tested, but no real prescription photo has been sent to the API. Section 4 covers these by hand.

---

## 2. Healthcare and privacy rules: where they are enforced

| Rule | Where it is enforced | Automated test |
|---|---|---|
| Never invent dosage instructions | Medicine fields are only what the patient typed or confirmed. The AI prompt is transcription-only, and the server clears unreadable values (`backend/src/ai/prescription-reader.ts`). | `backend` "AI output is cleaned…"; `prescriptions.test.cjs` |
| OCR results reviewed and confirmed; uncertainty flagged | Every candidate starts as `pending` and nothing is added by reading. Low or unreadable confidence shows "Please check". | `backend` prescriptions test ("reading does not add medicines") |
| A delivered reminder is not proof a dose was taken | Only an explicit button press creates a record. The server sets who recorded it and when, and refuses records for future doses. | `backend` dose log test; `schedules.test.cjs`; `reminders.test.cjs` |
| Missed doses are never invented | Doses before a schedule's `activeFrom`, or before a medicine was resumed (`activeSince`), are never counted as missed | `schedules.test.cjs`; `history.test.cjs` |
| Caregiver access needs patient authorisation and respects permissions | The server checks every caregiver request (`backend/src/routes/care.ts`): single-use 6-character codes bound to an email, 7-day expiry, unshared data never sent, caregivers can't change their own access, and every action is logged | `backend` caregivers test; `caregivers.test.cjs`; contract test |
| Patients only reach their own data | Every query filters by the signed-in user | `backend` medicines, prescriptions and dose log tests ("others cannot…") |
| Protect sensitive information | bcrypt passwords; the JWT is stored in the phone's secure store (device-only); signing out revokes the session; photos are private, file-type-checked and never cached on disk; responses are `no-store`; errors hide internal details; the image memory cache is cleared on sign-out | `backend` auth and profile tests; contract test ("password never stored", "sign-out clears the secure store") |
| No false feature claims | Password reset says it isn't available (no email service). AI reading says when it's switched off. Preview mode is clearly labelled. SMS and voice reminders are not offered. | `backend` "reading switched off…"; contract test (password reset) |

---

## 3. Integration fixes made in Module 11

| # | Problem found | Fix |
|---|---|---|
| 1 | Tests lived only in a temporary folder and would be lost | Moved into `mobile/tests/` with one shared loader, `npm test` and `npm run test:contract` |
| 2 | A screen that crashed showed a blank app | A friendly "Something went wrong / Try again" screen (`src/components/app-error-screen.tsx`), exported as Expo Router's `ErrorBoundary` from the root and signed-in layouts. Technical details appear in development builds only. |
| 3 | A dose a caregiver marked didn't appear on the patient's phone until the next sign-in | Dose records refresh quietly when Home or History opens and when the app returns to the foreground. This also cancels any pending follow-up reminder for that dose. |
| 4 | Doses were planned in the time zone saved at sign-in, so after travelling the patient and caregiver could see different "todays" | The app sends `X-Time-Zone` with each request and the server keeps the patient's zone current (tested) |
| 5 | Private photos stayed in the image memory cache after sign-out | `Image.clearMemoryCache()` on sign-out and when a session expires |
| 6 | The caregiver test failed when run after about 11 PM, because the test itself was wrong | Its expectation now matches the near-midnight case |

---

## 4. Manual test plan (run on real phones)

**Setup:** start the backend (`backend/README.md`) and set `EXPO_PUBLIC_API_URL` in `mobile/.env`. Install a development build (`npx expo run:android` or `eas build --profile development`); Expo Go cannot load `expo-secure-store`. Use **two phones**, or one phone signing in and out, for the patient and caregiver tests. Repeat the key flows (★) with large text (system font size at maximum) and with TalkBack or VoiceOver on.

| ID | Area | Steps | Expected result | Result |
|---|---|---|---|---|
| A1 ★ | Register | Welcome → Create account with valid details | Signed in to Home; no "preview" notice | |
| A2 | Validation | Try a weak password, a bad email, an empty name | Clear messages next to the fields; nothing sent | |
| A3 | Duplicate | Register the same email again | "An account with this email already exists" | |
| A4 ★ | Stay signed in | Fully close and reopen the app | Opens on Home without signing in | |
| A5 | Offline start | Airplane mode → reopen the app | Opens; screens show a connection message, not a crash | |
| A6 | Wrong password | Sign out → sign in with a wrong password | "The email or password is not correct" | |
| A7 | Forgot password | Forgot password → submit | Honest "not available yet" message; no claim that an email was sent | |
| A8 ★ | Sign out | Profile → Sign out → reopen the app | Welcome screen; reminders cancelled | |
| P1 | Profile | Edit name, date of birth, health info → Save | Saved; still there after reopening | |
| P2 | Unsaved changes | Edit, then press Back | "Discard changes?" prompt | |
| P3 | Photo | Add a profile photo; sign in on another phone | Photo appears on both | |
| M1 ★ | Add medicine | Add one with strength, amount and instructions | Appears in Medicines and the dashboard counts | |
| M2 | Stop / resume | Stop it for a while, then mark it as taking again | No missed doses for the stopped time (History) | |
| M3 | Delete | Delete a medicine that has marked doses | Gone from the list; History keeps its records, labelled "medicine deleted" | |
| S1 ★ | Schedule | Set times (one 5 minutes ago, one later) | Home shows "Due now" and "Upcoming"; nothing in the past is missed | |
| S2 ★ | Mark dose | "I've taken it" on the due dose | Taken, with the time; Undo works | |
| S3 | Missed | Wait past the "missed after" window | Shows Missed; "I took it late" is available | |
| R1 ★ | Reminder | Turn on reminders, allow notifications, wait for a dose time | Notification arrives; names hidden unless turned on; tapping it opens Home; the dose is **not** marked taken | |
| R2 | Test reminder | Reminders → Send a test | Arrives within seconds | |
| R3 | Permission denied | Deny notifications | Clear explanation and a link to Settings; no crash | |
| X1 ★ | Prescription | New prescription → take a photo → Save | Thumbnail shows; the photo opens full size | |
| X2 ★ | AI reading (key set) | Read medicines from photo | The Anthropic notice is shown before reading; results appear for review, uncertain ones marked "Please check"; nothing added yet | |
| X3 | Review | Correct one, add one, skip one | Only the confirmed medicine is added, with what you typed | |
| X4 | Reading off (no key) | Same as X2 on a server without a key | "Not switched on" message; manual adding works | |
| X5 | Not a prescription | Read a photo of something else | Warning that it doesn't look like a prescription; no medicines | |
| C1 ★ | Invite | Profile → Caregivers → Invite (default permissions) | A 6-character code; Share opens the share sheet | |
| C2 ★ | Accept | On phone 2, sign in with the invited email → enter the code → Accept | Shared view shows medicines and today's doses; **no** health info and no marking buttons | |
| C3 | Wrong account | Enter the code from a different email's account | "Sent to a different email address" | |
| C4 ★ | Permissions | Patient allows "Mark doses" and "Health info" | Caregiver sees health info and marks a due dose | |
| C5 ★ | Patient sees it | Patient opens Home | "Marked as taken by <name> (caregiver)" appears without signing out | |
| C6 ★ | Remove access | Patient removes access → caregiver refreshes | "You no longer have access" | |
| C7 | History | Patient opens the caregiver's access history | Every step is listed, newest first | |
| H1 ★ | History | History tab → 7 / 30 / 90 days, filters | Counts match the doses; "Share summary" text says "marked as taken" | |
| E1 | Server down | Stop the backend while using the app | Friendly connection errors; Retry works once it's back | |
| E2 | Session expiry | Revoke the session in the database (or wait for expiry) | The app returns to Welcome | |
| E3 | Crash screen (development build) | Temporarily throw in a screen | "Something went wrong / Try again" instead of a blank app | |
| U1 ★ | Large text | Maximum font size on the key screens | Text wraps; nothing cut off or overlapping; buttons still reachable | |
| U2 ★ | Screen reader | TalkBack or VoiceOver through Home, mark dose, History | Every control is announced with a clear label; statuses are read out, not shown by colour alone | |

---

## 5. Known limitations and risks

- **No offline copy of data:** the brief's "SQLite for appropriate local storage" is not built, so changes need a connection.
- **No account deletion:** there is no way to delete an account and its data from the app. This is a privacy gap, and Google Play requires it for apps with accounts. **Recommended before publishing.**
- **No email service:** so no email verification or password reset.
- **Caregiver updates and reminders on the patient's phone:** they appear when the patient opens the app. There are no push notifications to caregivers, for example about missed doses. A follow-up reminder already scheduled on the patient's phone can still fire if the caregiver marked the dose while the patient's app was closed.
- **Duplicated dose rules:** the app and the server each have a copy (`schedules/logic/generate-doses.ts` and `backend/src/domain/doses.ts`). Change both together.
- **HTTPS:** required beyond local testing. Android release builds block plain HTTP.
- **iPhone HEIC photos:** not accepted (JPEG, PNG and WebP only).
- **In-memory rate limiting:** it resets when the server restarts and isn't shared between several servers.
- **AI reading:** not yet run on real prescriptions. It spells out common shorthand ("1+0+1"), always marked "Please check".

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
| `npm test` | 15 logic test files (validation, dashboard, dashboard-week, medicines, course, plan and payment form, prescriptions, schedules, time-of-day, reminders, call-reminder, history, reports, report-email, caregivers), using the on-device preview services |
| `npm run test:contract` | Starts the backend from `../backend` with an in-process PostgreSQL, then runs the app's real API services against it. Nothing leaves the computer. |
| `npx expo-doctor` | Expo dependency and config health |
| `npx expo export --platform android` | The app bundles for Android |

From `backend/`:

| Command | What it checks |
|---|---|
| `npm run typecheck` / `npm run build` | Server types and production build |
| `npm test` | 15 end-to-end API checks and 53 admin checks on PostgreSQL (PGlite), using the same schema files as production |

### Last automated run: all passed

| Check | Result |
|---|---|
| Mobile typecheck, lint | 0 errors, 0 warnings |
| Mobile logic tests | 14 of 14 files passed |
| App↔server contract | Passed |
| Backend API tests | 15 of 15 and 53 of 53 admin checks passed |
| Backend typecheck and build | Passed |
| Mobile Android bundle with PDF reports | Built (3.8 MB) |
| expo-doctor | 19/20: four Expo packages are one patch or minor release behind (`expo`, `expo-notifications`, `expo-router`, `@expo/ui`). Updating is `npx expo install --fix`, left for approval. |
| Android bundle | Built (3.7 MB) |
| `npm audit` (production dependencies) | Backend: 0 vulnerabilities. Mobile: 4 findings (3 moderate, 1 critical), all in tools that run on the developer's computer and are not part of the app bundle: `minimatch` inside Expo's build-time fingerprint tool, and `cross-spawn` (Windows command-line handling) used by the Expo CLI, ESLint and image tooling. The `minimatch` fix npm offers downgrades Expo by six major versions, so it is not applied. `cross-spawn` can be updated with `npm audit fix`, which changes the lock file and is left for approval. Re-check after Expo updates. |

**Not covered automatically:** UI rendering and navigation on a device, real notifications, the camera and photo picker, the secure store on a real phone, and the AI reader calling Claude. The reader's output cleaning is tested, but no real prescription photo has been sent to the API. Section 4 covers these by hand.

---

## 2. Healthcare and privacy rules: where they are enforced

| Rule | Where it is enforced | Automated test |
|---|---|---|
| Never invent dosage instructions | Medicine fields are only what the patient typed or confirmed. The AI prompt is transcription-only, and the server clears unreadable values (`backend/src/ai/prescription-reader.ts`). | `backend` "AI output is cleaned…"; `prescriptions.test.cjs` |
| OCR results reviewed and confirmed; uncertainty flagged | Every candidate starts as `pending` and nothing is added by reading. Low or unreadable confidence shows "Please check". | `backend` prescriptions test ("reading does not add medicines") |
| A delivered reminder is not proof a dose was taken | Only an explicit button press creates a record. The server sets who recorded it and when, and refuses records for future doses. | `backend` dose log test; `schedules.test.cjs`; `reminders.test.cjs` |
| Missed doses are never invented | Doses before a schedule's `activeFrom`, or before a medicine was resumed (`activeSince`), are never counted as missed | `schedules.test.cjs`; `history.test.cjs` |
| Caregiver access needs patient authorisation and respects permissions | The server checks every caregiver request (`backend/src/routes/care.ts`): single-use 6-character codes bound to an email, 7-day expiry, unshared data never sent, caregivers can't change their own access or details, only the patient can rename a caregiver (`PUT /care/links/:id/details`; the email is fixed), and every access change is logged | `backend` caregivers test; `caregivers.test.cjs`; contract test |
| Patients only reach their own data | Every query filters by the signed-in user | `backend` medicines, prescriptions and dose log tests ("others cannot…") |
| Protect sensitive information | bcrypt passwords; the JWT is stored in the phone's secure store (device-only); signing out revokes the session; photos are private, file-type-checked and never cached on disk; responses are `no-store`; errors hide internal details; the image memory cache is cleared on sign-out | `backend` auth and profile tests; contract test ("password never stored", "sign-out clears the secure store") |
| Premium-only features can't be unlocked from the app | The server decides the plan (`GET /plan`, from the admin-recorded subscription) and refuses AI reading on Basic (403 `premium_required`) before calling the AI. The app's plan is display-only and fails closed (Basic) while loading. Without a server, the preview's "Demo: use Premium" switch is labelled as such. | `backend` plan tests; `plan.test.cjs`; contract test (Basic refused, Premium after an admin gives days) |
| No false feature claims | Password reset emails a 6-digit code only when the server has email (Brevo) set up; otherwise it says it isn't available. Emailing a report sends a real email with the PDF attached only when the server confirms email is set up; otherwise it is a labelled demo that shows "Demo: no email was sent" (`reportEmailService.delivers` is `false`). Reminder emails are off by default and only offered when the server can send email. AI reading says when it's switched off. Preview mode is clearly labelled. SMS and real voice calls are not offered: the Premium call reminder is a simulated screen labelled "DEMO · SIMULATED CALL", and says no phone call is made. Sample AI results are labelled as made up. | `backend` "reading switched off…"; contract test (password reset); `call-reminder.test.cjs` |
| A call reminder is never proof a dose was taken | Accepting, declining or ending the demo call records nothing; the call only repeats the patient's own medicine details and asks them to mark the dose in Carevia. Premium only (`callsAllowed` in the reminder plan, and the call screen checks the plan again). | `call-reminder.test.cjs`; `reminders.test.cjs` |
| Reports go only where the patient chooses | Reports are made on the phone from the patient's own records. The demo email defaults to the patient's registered address; another address needs a ticked consent first, and sample reports are marked "[SAMPLE]" in the subject. | `report-email.test.cjs`; `reports.test.cjs` |
| Paid AI reading can't be run without limit | Besides the Premium check, the server allows at most 20 readings per account per hour (429 with a plain message, the AI is not called) | `backend` prescriptions test |
| Extracting medicines is the patient's choice | After saving, Premium accounts are asked whether to read the photo; "No" keeps it saved and sends nothing to the AI service. Basic accounts see the Premium message instead of a read button; the app refuses reading (including sample results) when the plan does not allow it, and the server refuses it again. | `backend` plan tests; contract test |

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

## 3a. Backend integration and security review (Module 14)

**Where each feature gets its data.** Existing endpoints were reused; no endpoint is duplicated.

| Need from the brief | How it is served | Change in Modules 1–14 |
|---|---|---|
| Plan information | `GET /plan` | None (existing) |
| Subscription validation | `requirePlanFeature` on the server, before any Premium action; the app's plan is display-only | None (existing) |
| Schedules | `/schedules` routes | None |
| Reminder management | Local notifications planned on the phone; settings saved on the phone per account | App only (settings now saved, see below) |
| OCR (AI reading) | `POST /prescriptions/:id/read` | Per-account hourly limit added |
| History | `GET /dose-log` | None |
| Reports | Made on the phone from the records above | None: no report endpoint is needed |
| Email delivery | Demo only, nothing is sent | None. A real service would be a new `POST /reports/email` (see `src/features/reports/services/report-email-service.ts`) |
| Caregivers | `/care` routes | `PUT /care/links/:id/details` (Module 10) |

**Backend changes, with reasons.**

| Change | Why | Endpoint / table | Effect on existing users | How it is tested |
|---|---|---|---|---|
| Caregiver name and relationship can be corrected (Module 10) | Patients could not fix a misspelt name without removing access | `PUT /care/links/:id/details`; existing `care_links` columns, no new table | None until used. Only the patient, only on pending or active links | `backend` caregivers test; contract test |
| AI reading limited to 20 per account per hour (Module 14) | Each reading calls a paid AI service with a medical photo; one account (or a stolen token) could otherwise run it without limit | `POST /prescriptions/:id/read`; no database change | None in normal use. The 21st reading in an hour is refused with a plain message; the photo stays saved and medicines can still be added by hand | `backend` prescriptions test (20 allowed, the 21st refused, the AI not called) |
| Rate limiter made reusable (Module 14) | So limits can be keyed by account as well as by IP address | `backend/src/http/rate-limit.ts`; sign-in and registration limits unchanged | None | `backend` auth tests (still pass) |
| Plan wording: "Call reminders (demo)" (Module 7) | The feature list must not suggest real phone calls | `GET /plan` text only | Wording only | `backend` plan and admin tests |

**App change:** reminder settings (on/off, names, second reminder, demo call) are now saved in the phone's secure store, one entry per account. Reminders are local to the phone, so the server and database are unchanged. A damaged or older entry falls back to the private defaults (`reminders.test.cjs`).

**Security review: checked and found in place.** Every patient route requires a signed-in session. JWTs are HS256 only, and each request checks that the session is not revoked and the account is active. Every query is filtered by the signed-in user, and the dose log checks medicine ownership. Sign-in and registration are rate-limited. Uploads are limited in size and checked by their file contents. JSON bodies are limited to 200 kB. Responses use helmet headers and `Cache-Control: private, no-store`. The admin code has no access to medical records or photos. There are no secrets in the code: `.env` files are gitignored, and the app's `.env` holds only the server address.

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
| P4 ★ | Plan on Profile | Profile on a Basic account, then on Premium (admin gives days) | Badge under the name; one "Your plan" card that opens Plans (both plans, features, price, "Get Premium"). Health information shows blood group only; medicines and prescriptions are on the Medicines tab | |
| P6 ★ | Pay for Premium | Plans → Get Premium → pick Meezan Bank or Easypaisa → enter a transaction ID → add a receipt screenshot → Send for checking | Both accounts show the title Muhammad Ihtisham Sajjad and the number (press and hold to copy); empty or bad fields are explained; after sending, "Payment details sent"; Plans then shows "We're checking your payment" with the button disabled; the plan stays Basic | |
| P7 ★ | Admin checks the payment | Admin dashboard → Payment requests → open the screenshot, compare the transaction ID → Approve (days, amount, date) | The request moves to Approved; the patient's Premium end date moves on by those days; Payments lists it; reopening the app shows Premium and "Payment confirmed" | |
| P8 | Admin rejects | Send another payment → reject with a reason | The patient sees "could not be confirmed" with the reason and can send again; a rejected transaction ID can be sent again | |
| P9 | Upgrade prompt | Basic account → a Premium action (read prescription, call reminders) → Upgrade | Sheet with Premium's features, price, Meezan Bank / Easypaisa; "Pay for Premium" opens payment; "Not now" or ✕ closes it | |
| H1 | Home charts | Home with a few days of marked doses | Medicines / streak / missed tiles; 7-day bar chart (taken, skipped, missed; tap a day for its counts); "Ending soon" for courses ending within 7 days | |
| P5 | Records on Profile | Profile with a few medicines, prescriptions and a caregiver | Newest 3 of each; "See all" opens the full list; counts match | |
| M5 ★ | Course length | Add a medicine → start date → "7 days" | End date set 6 days after the start; "7 days, counting the first and last day · ends …"; typing another number (e.g. 21) also works; details show "Day N of 7" and days left | |
| M6 | Course ended | A medicine whose end date has passed, still marked as taking | "Course ended" chip and a note to mark it as stopped; it is **not** stopped automatically | |
| M1 ★ | Add medicine | Add one with strength, amount and instructions | Appears in Medicines and the dashboard counts | |
| M2 | Stop / resume | Stop it for a while, then mark it as taking again | No missed doses for the stopped time (History) | |
| M3 | Delete | Delete a medicine that has marked doses | Gone from the list; History keeps its records, labelled "medicine deleted" | |
| S1 ★ | Schedule | Set times (one 5 minutes ago, one later) | Home shows "Due now" and "Upcoming"; nothing in the past is missed | |
| S2 ★ | Mark dose | "I've taken it" on the due dose | Taken, with the time; Undo works | |
| S3 | Missed | Wait past the "missed after" window | Shows Missed; "I took it late" is available | |
| R1 ★ | Reminder | Turn on reminders, allow notifications, wait for a dose time | Notification arrives; names hidden unless turned on; tapping it opens Home; the dose is **not** marked taken | |
| R2 | Test reminder | Reminders → Send a test | Arrives within seconds | |
| R3 | Permission denied | Deny notifications | Clear explanation and a link to Settings; no crash | |
| R4 ★ | Schedule edited | Reminders → note "Coming up" → change that medicine's times → back to Reminders | "Coming up" shows only the new times; the old time never fires | |
| R5 ★ | Medicine stopped or deleted | Stop (or delete) a scheduled medicine → Reminders | Its reminders are gone from "Coming up" and do not fire | |
| R6 | App closed | Send a test reminder, leave Carevia straight away (and separately, swipe it away) | Record whether it arrives on this phone model. Some phones hold back closed apps' notifications to save battery. | |
| R7 | Missed rule | Schedule with "missed after 30 min" and second reminder after 30 min | No second reminder (it would come after the dose counts as missed). With 15 min: one second reminder. | |
| R8 ★ | Settings kept | Reminders → turn names on and the second reminder off → close Carevia fully → open it | Both settings are as you left them. Sign in as another account on the same phone: that account has its own settings | |
| S4 ★ | Time of day | Schedule → tap Morning 8:00 AM and Night 9:00 PM | Both chips ticked, "2 of 8 chosen"; tap 8:00 AM again to remove it | |
| S5 | Other time | Morning → Other time → 7:30 AM; then tap the 7:30 AM chip → 6:45 AM; then its × | Appears under Morning; changes; is removed. A time picked as 2:00 AM appears under Night | |
| S6 | Limit | Choose 8 times | Other suggestions and "Other time" are disabled with a note; removing one enables them | |
| S7 ★ | Number of days | Start date 4 Dec → "7 days", then type 21 | End date 10 Dec, then 24 Dec; "21 days, counting the first and last day"; typing 0 or 800 shows an error and changes nothing | |
| S8 ★ | Review before saving | Fill a schedule → Review and save | Summary shows times by part of the day, days, dates, length, missed-after and next doses. "Change something" returns with nothing saved; "Save schedule" saves | |
| X1 ★ | Prescription | New prescription → take a photo → Save | Thumbnail shows; the photo opens full size | |
| X2 ★ | AI reading (key set) | Read medicines from photo | The Anthropic notice is shown before reading; results appear for review, uncertain ones marked "Please check"; nothing added yet | |
| X3 | Review | Correct one, add one, remove one | Only the confirmed medicine is added, with what you typed | |
| X11 ★ | Remove and put back | Review → Remove a wrong medicine → Put it back | Shows "Removed", then "To review" again; the summary line ("2 added · 1 removed · 1 to review") updates; nothing is added by removing | |
| X12 ★ | Frequency after confirming | Review → Check and add → Confirm and add | The schedule screen opens with "<name> is added to your medicines" and "Your prescription says: …"; choose times and save, or Cancel; either way you are back on the review list | |
| X13 | Missed medicine | Review → Add a medicine that was missed | Blank form with the photo button; saved only after the confirmation tick | |
| X6 ★ | Plan: Basic | Basic account → Read medicines from photo | "Premium feature" message; the prescription stays saved; manual adding works | |
| X7 ★ | Plan: Premium | In the admin dashboard give the account Premium days → reopen the app → Profile | Current plan shows Premium with its end date; AI reading works | |
| X8 ★ | Upload: Basic | Basic account → Add Prescription → photo → Save | Details open with "Prescription saved"; a Premium message replaces the read button; the photo can be viewed and deleted; no AI prompt | |
| X9 ★ | Upload: Premium, No | Premium → Add Prescription → Save → "No, just keep it" | The photo stays saved, nothing is read; "Read medicines from photo" is still offered on the page | |
| X10 ★ | Upload: Premium, Yes | Same, but "Yes, read the medicines" | Reading starts, then the review screen; nothing is added until each medicine is confirmed | |
| D1 ★ | Demo call: Basic | Basic → Reminders | "Call reminders" shows the Premium message; no switch and no try button | |
| D2 ★ | Demo call: try | Premium → Reminders → Try a demo call | Full-screen call marked "DEMO · SIMULATED CALL", Carevia, "Medication Reminder", Accept and Decline; the phone vibrates; Accept shows the timer, your next dose's medicines and End call; nothing is marked as taken | |
| D3 ★ | Demo call: reminder, app open | Turn on "Ring like a call (demo)", schedule a dose 2 minutes ahead, keep Carevia open | The reminder notification shows and the call screen opens at the dose time | |
| D4 | Demo call: reminder tapped | Same with Carevia closed, then tap the reminder | Carevia opens on the call screen (it does not ring by itself while closed) | |
| D5 | Demo call: no answer and privacy | Let it ring; and with "Show medicine names" off | Ends as "No answer" after about 45 s; names are not shown while ringing, only after Accept | |
| X4 | Reading off (no key) | Same as X2 on a server without a key | "Not switched on" message; manual adding works | |
| X5 | Not a prescription | Read a photo of something else | Warning that it doesn't look like a prescription; no medicines | |
| C1 ★ | Invite | Profile → Caregivers → Invite (default permissions) | A 6-character code; Share opens the share sheet | |
| C2 ★ | Accept | On phone 2, sign in with the invited email → enter the code → Accept | Shared view shows medicines and today's doses; **no** health info and no marking buttons | |
| C3 | Wrong account | Enter the code from a different email's account | "Sent to a different email address" | |
| C4 ★ | Permissions | Patient allows "Mark doses" and "Health info" | Caregiver sees health info and marks a due dose | |
| C5 ★ | Patient sees it | Patient opens Home | "Marked as taken by <name> (caregiver)" appears without signing out | |
| C6 ★ | Remove access | Patient removes access → caregiver refreshes | "You no longer have access" | |
| C7 | History | Patient opens the caregiver's access history | Every step is listed, newest first | |
| C8 ★ | Edit caregiver details | Patient → caregiver → Edit name or relationship → change both → Save | Name and relationship update in the list and on the page; the email is shown but cannot be changed; permissions unchanged | |
| C9 | Edit after removal | Remove access, then open the caregiver | No edit button; the details stay as a record | |
| H1 ★ | History | History tab → Last 7 / 30 / 90 days, filters | Counts match the doses; "Share summary" text says "marked as taken" | |
| H2 ★ | Today and Yesterday | History → Today, then Yesterday | Today shows only doses whose time has passed (later ones are not "missed"); Yesterday shows only yesterday's doses | |
| H3 ★ | Custom dates | History → Choose dates → From 1st, To 15th of a past month | Only doses from those days, both ends included; the summary says "1 to 15 <month> <year>"; an end date before the start, or a start in the future, shows a message and no list | |
| RP1 ★ | Report | Profile → Reports (or the document button on History) → Taken / Skipped / Missed Summary → Last 30 days → Generate report | Patient, period and "Made on"; totals and per-medicine lines match History for the same dates | |
| RP2 ★ | Date range | Reports → Start 1st, End 15th → Medication Activity Report | Only those days appear, oldest first, with each dose's time, status and who marked it | |
| RP3 | Prescriptions report | Reports → Prescription Records Report for a period with a prescription | It lists the prescription (doctor, date, medicines added, notes); never the photo | |
| RP4 ★ | Share as text | Generate → Share as text → choose a notes or email app | The phone's share sheet opens with the report text; Carevia itself sends nothing | |
| RP7 ★ | PDF | (New development build) Generate → Save or share as PDF → Save to Files (or Drive), then open it | A4 PDF with the Carevia header, patient, period, "Made on", every section and the notes, matching the preview; long reports continue on further pages | |
| RP8 | Sample PDF | (Preview) Try a sample report → Save or share as PDF | The PDF starts with "SAMPLE REPORT" | |
| RP5 | Sample (preview only) | Without a server: Reports → Try a sample report | Marked "SAMPLE REPORT" with "Sample medicine" names; nothing appears in History afterwards | |
| RP6 | Changing choices | Generate, then change the type or a date | The old preview disappears until you generate again | |
| EM1 ★ | Demo email | Reports → Generate → in "Email this report", tap Prepare email (demo) | "Preparing your report…", then "Demo: no email was sent" with To (your registered email), Subject and Contents. No email arrives | |
| EM2 | Another address | Type a different email in "Send to" → Prepare email (demo) without ticking the consent box, then tick it | Refused with a message until the box is ticked; then the demo result shows the new address | |
| EM3 | Sample subject | (Preview) Try a sample report → Prepare email (demo) | The subject starts with "[SAMPLE]" | |
| SEC1 | AI reading limit | (Premium, server) Read prescriptions 21 times within an hour | The 21st shows "You have read 20 prescriptions in the last hour…"; the photo stays saved; medicines can still be added by hand | |
| SEC2 | Admin privacy | Admin dashboard → open a patient | Plan and account details only; no medicines, doses or photos | |
| E1 | Server down | Stop the backend while using the app | Friendly connection errors; Retry works once it's back | |
| E2 | Session expiry | Revoke the session in the database (or wait for expiry) | The app returns to Welcome | |
| E3 | Crash screen (development build) | Temporarily throw in a screen | "Something went wrong / Try again" instead of a blank app | |
| U1 ★ | Large text | Maximum font size on the key screens | Text wraps; nothing cut off or overlapping; buttons still reachable | |
| U2 ★ | Screen reader | TalkBack or VoiceOver through Home, mark dose, History | Every control is announced with a clear label; statuses are read out, not shown by colour alone | |

---

## 5. Known limitations and risks

- **No offline copy of data:** the brief's "SQLite for appropriate local storage" is not built, so changes need a connection.
- **No account deletion:** there is no way to delete an account and its data from the app. This is a privacy gap, and Google Play requires it for apps with accounts. **Recommended before publishing.**
- **Email needs the server to be set up:** reports, password reset codes and reminder emails are sent through Brevo only when `BREVO_API_KEY` and `EMAIL_FROM` are set in `backend/.env`. There is no email address verification at sign-up.
- **Caregiver updates and reminders on the patient's phone:** they appear when the patient opens the app. There are no push notifications to caregivers, for example about missed doses. A follow-up reminder already scheduled on the patient's phone can still fire if the caregiver marked the dose while the patient's app was closed.
- **Reminder settings stay on one phone:** they are saved on the phone, per account, not on the server. Signing in on a new phone starts with the default (private) settings.
- **Report email without email set up:** the app then shows a labelled demo ("Demo: no email was sent") with the message that would be sent. With email set up, the report is sent with the PDF attached.
- **Reports:** made on the phone from the records it has loaded; nothing about them is stored on the server. PDFs are written to Carevia's private cache folder and are removed when the phone clears its cache, not straight after sharing (removing them at once could break a share that is still in progress).
- **Demo call reminder:** a simulated screen in the app, not a phone call. It can only appear while Carevia is open or when the reminder is tapped; it cannot ring a locked phone like a real call. Real calls would need a server-side calling service (see `src/features/call-reminder/logic/call-reminder.ts`).
- **Reminders are local only:** they are scheduled on the phone by `expo-notifications`; nothing is sent from the server. Whether they arrive while the app is closed depends on the phone's battery settings and is checked by hand (R6), not assumed.
- **Duplicated dose rules:** the app and the server each have a copy (`schedules/logic/generate-doses.ts` and `backend/src/domain/doses.ts`). Change both together.
- **HTTPS:** required beyond local testing. Android release builds block plain HTTP.
- **iPhone HEIC photos:** not accepted (JPEG, PNG and WebP only).
- **In-memory rate limiting:** sign-in, registration and AI reading limits reset when the server restarts and aren't shared between several servers.
- **AI reading:** not yet run on real prescriptions. It spells out common shorthand ("1+0+1"), always marked "Please check".

---

## 6. Requirements coverage (Module 15)

Each requirement in the refinement brief, where it is built, and how it is checked. "Manual" refers to the rows in section 4.

| Brief | Requirement | Where | Checked by |
|---|---|---|---|
| 3 | Basic: register, log in, profile, medicines, schedules, notifications, prescriptions, history, caregivers, reports, demo email | `features/auth`, `profile`, `medicines`, `schedules`, `reminders`, `prescriptions`, `history`, `caregivers`, `reports` | Contract test; manual A–RP, EM |
| 3 | Basic cannot use OCR; upgrade message shown | `PremiumRequiredNotice` on the prescription page; provider refuses; server 403 `premium_required` | `backend` plan tests; contract test; manual X8 |
| 3 | Premium: OCR, optional extraction, review before saving, demo call, Premium indicators | `prescriptions` review screens; `call-reminder`; `PlanBadge` on Profile, Reminders, prescription page | `prescriptions.test.cjs`; `call-reminder.test.cjs`; manual X, D |
| 3 | Plan shown; can't be bypassed from the app; no payments | `GET /plan`; `requirePlanFeature`; app plan fails closed | `plan.test.cjs`; `backend` plan tests |
| 4 | Profile: name, email, details, plan, account, prescriptions and medicines in separate sections, caregivers, history, reports; editable | `profile-screen.tsx`, `profile-records.tsx`, `edit-profile-screen.tsx` | Contract test (profile); manual P1–P5 |
| 5 | Medicines: add, edit, delete, details, strength, instructions, start, duration, end date, schedule, active/stopped | `medicines` screens; `course-length-field.tsx`; `ScheduleSummaryCard` on the details page | `medicines.test.cjs`; `course.test.cjs` |
| 5 | Schedule by Morning / Afternoon / Evening / Night with suggested and custom times; several times; edit and remove; start date and days or end date; review before saving; update or stop | `DAY_PERIODS` (configurable) in `schedules/constants.ts`; `time-of-day-picker.tsx`; `schedule-review.tsx` | `time-of-day.test.cjs`; `schedules.test.cjs`; manual S4–S8 |
| 6 | Local notifications for both plans; taken, skipped and missed (clear window); permissions; re-planned on edit; cancelled on stop or delete | `reminders/logic/plan-reminders.ts`, `notification-scheduler.ts`; settings saved per account | `reminders.test.cjs`; manual R1–R8 |
| 7 | Premium demo call: branding, "Medication Reminder", Accept, Decline, End; labelled DEMO; not for Basic; modular | `call-reminder/`; `CALL_CHANNEL.isRealCall = false` | `call-reminder.test.cjs`; manual D1–D5 |
| 8 | Prescription upload for both plans; view and delete; Premium asked before extraction; No keeps it saved; review, edit, remove, add missed; confirm before saving; nothing saved automatically; unclear photos handled; no admin access | `prescriptions/`; backend `routes/prescriptions.ts`, `ai/prescription-reader.ts` | `backend` prescriptions tests; contract test; manual X1–X13, SEC2 |
| 9 | Caregivers: add, view, edit details, remove with confirmation, status; own connections only | `caregivers/`; backend `routes/care.ts` | `caregivers.test.cjs`; `backend` caregivers test; manual C1–C9 |
| 10 | History: name, date, time, taken / skipped / missed; Today, Yesterday, 7, 30 (and 90) days, custom; upcoming never missed; one time zone | `history/`; `X-Time-Zone` header | `history.test.cjs`; manual H1–H3 |
| 11 | Reports: five types, start and end dates, generate, preview, download (PDF) and share; only that period | `reports/logic/build-report.ts`, `report-html.ts`, `services/report-pdf.ts`, `reports-screen.tsx` | `reports.test.cjs`; manual RP1–RP8 |
| 11 | Demo email: registered email, destination, "preparing", labelled demo result, never claims delivery, modular | `email-report-card.tsx`, `report-email-service.ts` | `report-email.test.cjs`; manual EM1–EM3 |
| 12 | Demo data labelled, never saved as real | Preview mode labels; sample AI results; sample reports marked SAMPLE | `reports.test.cjs`; manual RP5 |
| 13 | Backend reused; no duplicate endpoints; changes explained | Section 3a | `backend` tests |

**Not met yet, and why:**
- **Real email and real calls:** demos by design at this stage (brief sections 7 and 11).

**Fixed in Module 15:** the demo call screen could be blocked until the app restarted if a request to open it never showed the screen (for example, a reminder tapped while navigation was still starting). Requests now expire after 3 seconds (`open-call-screen.ts`; tested in `call-reminder.test.cjs`).

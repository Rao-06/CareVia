# Carevia backend

Node.js + Express + PostgreSQL API for the Carevia mobile app, with JWT sign-in and optional AI prescription reading (Claude).

## 1. Create the database (once)

You run these yourself with `psql` (or the same SQL in pgAdmin). Nobody else needs your `postgres` password.

1. Open `db/00-create-database.sql` and replace `CHANGE_ME` with a strong password for the app's database user.
2. Create the user and the database (you will be asked for the **postgres** password):

   ```powershell
   & "D:\PostgreSQL\17\bin\psql.exe" -U postgres -d postgres -f db/00-create-database.sql
   ```

3. Create the tables (you will be asked for the **carevia_app** password from step 1):

   ```powershell
   & "D:\PostgreSQL\17\bin\psql.exe" -U carevia_app -d carevia -f db/01-schema.sql
   ```

4. Put `CHANGE_ME` back in `db/00-create-database.sql` before committing, so the real password is not saved in git.

## 2. Configure

```powershell
Copy-Item .env.example .env
```

Edit `.env`:

- `DATABASE_URL`: `postgres://carevia_app:<your password>@localhost:5432/carevia`
- `JWT_SECRET`: a long random value. Generate one with:
  `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
- `ANTHROPIC_API_KEY`: optional. Set it to turn on automatic prescription reading. Prescription photos are then sent to Anthropic to be read. Leave it empty to keep reading off.

`.env` and `uploads/` are git-ignored. Never commit them.

## 3. Run

```powershell
npm install
npm run dev      # development, restarts on changes
# or
npm run build
npm start
```

The server prints `API listening on port 4000`, and whether automatic reading is on. Check it at `http://localhost:4000/health`.

## 4. Connect the app

In `mobile/.env` set `EXPO_PUBLIC_API_URL` to an address your phone can reach, for example `http://192.168.1.20:4000`. Use your computer's local network IP, not `localhost`. Then restart `npx expo start`. Windows Firewall may ask to allow Node.js on private networks.

If `EXPO_PUBLIC_API_URL` is empty, the app runs the on-device development preview instead.

## Tests

```powershell
npm test         # end-to-end API checks on an in-process PostgreSQL (PGlite); no database or API key needed
npm run typecheck
```

## API overview

All routes except `/health` and `/auth/register|login|password-reset` need `Authorization: Bearer <token>`. Each patient only ever reaches their own data. Caregivers reach a patient's data only through `/care/caring/...`, and only the parts the patient allowed.

| Area | Routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/password-reset` (returns 501: no email service yet) |
| Profile | `GET/PUT /profile`, `GET/PUT/DELETE /profile/avatar` |
| Medicines | `GET/POST /medicines`, `PUT/DELETE /medicines/:id`, `PATCH /medicines/:id/status` |
| Schedules | `GET /schedules`, `PUT/DELETE /medicines/:id/schedule` |
| Dose records | `GET /dose-log`, `PUT/DELETE /dose-log/:doseId` |
| Prescriptions | `GET/POST /prescriptions`, `GET /prescriptions/:id/photo`, `POST /prescriptions/:id/read`, `PUT /prescriptions/:id/extraction`, `PATCH /prescriptions/:id/candidates/:candidateId`, `DELETE /prescriptions/:id` |
| Caregivers (patient) | `GET/POST /care/links`, `PUT /care/links/:id/permissions`, `POST /care/links/:id/revoke`, `GET /care/links/:id/events` |
| Caregivers (caregiver) | `GET /care/caring`, `POST /care/invites/preview|accept|decline`, `POST /care/caring/:id/leave`, `GET /care/caring/:id/view`, `PUT/DELETE /care/caring/:id/doses/:doseId` |

## Security notes

- Passwords are hashed with bcrypt and never stored or logged.
- Sign-in tokens are signed JWTs tied to a session row. Signing out revokes the session.
- Sign-in endpoints are rate-limited.
- Uploaded photos get random file names. They are checked to be real JPEG/PNG/WebP images and served only to their owner, never cached.
- Errors never expose internal details to the app.
- For anything beyond local testing, serve the API over **HTTPS**. Plain HTTP is only for your own network while developing.

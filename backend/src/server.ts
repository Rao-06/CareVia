import { createReader } from './ai/choose-reader.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPgDb } from './db.js';
import { createMailer } from './email.js';
import { startAccountDeletions } from './account-deletion.js';
import { startReminderEmails } from './reminder-emails.js';

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (error) {
  // A clear message instead of a stack trace: usually backend/.env is missing.
  console.error(`[carevia] ${error instanceof Error ? error.message : String(error)}`);
  console.error('[carevia] Copy .env.example to .env and fill it in (see README.md, "Configure").');
  process.exit(1);
}
const db = createPgDb(config.DATABASE_URL);

// Check the database before accepting requests, with a clear message if it fails.
try {
  await db.query('SELECT 1 FROM users LIMIT 1');
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[carevia] cannot use the database: ${reason}`);
  console.error('[carevia] Check DATABASE_URL in backend/.env and that db/01-schema.sql has been run.');
  process.exit(1);
}

// Sign-in checks account status (db/03-account-status.sql). Without the
// column every request would fail, so stop here with a clear message instead.
try {
  await db.query('SELECT status FROM users LIMIT 1');
} catch {
  console.error('[carevia] the database needs an update: run db/03-account-status.sql (see README.md).');
  process.exit(1);
}

// The admin dashboard needs db/02-admin.sql. The mobile API works without it.
const adminReady = await db
  .query('SELECT 1 FROM admin_users LIMIT 1')
  .then(() => true)
  .catch(() => false);
if (!adminReady) {
  console.warn('[carevia] admin dashboard tables are missing: run db/02-admin.sql to enable admin sign-in.');
}

// The admin pages need db/04-plans.sql and db/05-subscriptions.sql. The mobile API doesn't.
const subscriptionsReady = await db
  .query('SELECT 1 FROM plans, subscriptions LIMIT 0')
  .then(() => true)
  .catch(() => false);
if (adminReady && !subscriptionsReady) {
  console.warn('[carevia] admin pages need a database update: run db/04-plans.sql and db/05-subscriptions.sql.');
}

// Plan benefits (db/06-plan-benefits.sql): optional; the Plans page explains when it's missing.
if (subscriptionsReady) {
  const benefitsReady = await db
    .query('SELECT benefits FROM plans LIMIT 0')
    .then(() => true)
    .catch(() => false);
  if (!benefitsReady) console.warn('[carevia] plan benefits need a database update: run db/06-plan-benefits.sql.');
}

const reader = createReader(config);
const mailer = createMailer(config);
const app = createApp({ config, db, reader, mailer });

// Email features (db/08-email.sql): password reset codes and reminder emails.
const emailTablesReady = await db
  .query('SELECT 1 FROM password_resets, email_preferences, dose_reminder_emails LIMIT 0')
  .then(() => true)
  .catch(() => false);
if (mailer.configured && !emailTablesReady) {
  console.warn('[carevia] password reset and reminder emails need a database update: run db/08-email.sql.');
}
const stopReminderEmails = startReminderEmails(db, mailer);
// Accounts deleted by their owners more than 10 days ago (db/14): free the email.
const stopAccountDeletions = startAccountDeletions(db);

// Express 5 passes a failed listen (e.g. the port is taken) to this callback.
// Say so and stop, instead of printing "listening" and exiting silently.
const server = app.listen(config.PORT, (error?: Error) => {
  if (error) {
    const busy = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(
      busy
        ? `[carevia] Port ${config.PORT} is already in use: another copy of the server is probably still running. Stop it (Ctrl+C in its terminal, or close that terminal) and start again, or set a different PORT.`
        : `[carevia] Could not start the server: ${error.message}`,
    );
    process.exit(1);
  }
  console.log(`[carevia] API listening on port ${config.PORT}`);
  console.log(`[carevia] automatic prescription reading: ${reader ? `on (${reader.provider})` : 'off (no ANTHROPIC_API_KEY or GEMINI_API_KEY)'}`);
  console.log(`[carevia] email (Brevo): ${mailer.configured ? 'on' : 'off (no BREVO_API_KEY / EMAIL_FROM)'}`);
});

const shutdown = () => {
  stopReminderEmails();
  stopAccountDeletions();
  server.close(() => {
    void db.close().finally(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

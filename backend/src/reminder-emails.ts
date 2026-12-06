import { Router } from 'express';
import { z } from 'zod';

import type { Db } from './db.js';
import { brandedEmail, type Mailer } from './email.js';
import { currentUser } from './http/auth.js';
import { ApiError } from './http/errors.js';
import { patientTodayDoses } from './routes/care.js';

/** How often the server looks for doses that are due. */
export const REMINDER_CHECK_MS = 60_000;
/** A dose is emailed only in its first minutes; after a server restart, older doses are not emailed late. */
export const REMINDER_LOOKBACK_MINUTES = 10;

/** Postgres "table does not exist": db/08-email.sql hasn't been run. */
const missingTable = (error: unknown) => (error as { code?: string } | null)?.code === '42P01';

const preferencesBody = z.object({ doseReminders: z.boolean() });

/**
 * GET /email-preferences  { doseReminders, available }
 * PUT /email-preferences  { doseReminders }
 *
 * Medicine-time reminder emails are off unless the patient turns them on.
 * `available` is false when this server cannot send email (or its database
 * needs db/08-email.sql), so the app can say so instead of offering a switch
 * that does nothing.
 */
export function emailPreferencesRoutes(db: Db, mailer: Mailer): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const user = currentUser(req);
    try {
      const { rows } = await db.query<{ dose_reminders: boolean }>(`SELECT dose_reminders FROM email_preferences WHERE user_id = $1`, [user.id]);
      res.json({ doseReminders: rows[0]?.dose_reminders ?? false, available: mailer.configured, email: user.email });
    } catch (error) {
      if (!missingTable(error)) throw error;
      res.json({ doseReminders: false, available: false, email: user.email });
    }
  });

  router.put('/', async (req, res) => {
    const user = currentUser(req);
    const body = preferencesBody.parse(req.body ?? {});
    if (body.doseReminders && !mailer.configured) {
      throw new ApiError(503, 'email_not_configured', 'This Carevia server cannot send emails yet, so reminder emails can’t be turned on.');
    }
    try {
      await db.query(
        `INSERT INTO email_preferences (user_id, dose_reminders) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET dose_reminders = EXCLUDED.dose_reminders, updated_at = now()`,
        [user.id, body.doseReminders],
      );
    } catch (error) {
      if (missingTable(error)) {
        throw new ApiError(503, 'database_update_needed', 'Reminder emails need a database update (db/08-email.sql). Please contact the Carevia team.');
      }
      throw error;
    }
    res.json({ doseReminders: body.doseReminders, available: mailer.configured, email: user.email });
  });

  return router;
}

const timeIn = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(new Date(iso));

/**
 * Emails patients who turned reminder emails on when one of their doses is
 * due: once per dose, only while it is not yet marked, and only in its first
 * few minutes. Doses at the same time go in one email. Each dose is recorded
 * in dose_reminder_emails BEFORE sending, so two servers or a slow send
 * never email it twice. Returns how many emails were sent.
 */
export async function sendDueReminderEmails(db: Db, mailer: Mailer, now = new Date()): Promise<number> {
  if (!mailer.configured) return 0;
  let users;
  try {
    ({ rows: users } = await db.query<{ id: string; email: string; full_name: string; time_zone: string }>(
      `SELECT u.id, u.email, u.full_name, u.time_zone FROM email_preferences p JOIN users u ON u.id = p.user_id
        WHERE p.dose_reminders AND u.status = 'active'`,
    ));
  } catch (error) {
    if (missingTable(error)) return 0;
    throw error;
  }

  let sent = 0;
  for (const user of users) {
    const doses = (await patientTodayDoses(db, user.id, now)).filter((d) => {
      const at = new Date(d.scheduledAt).getTime();
      return !d.record && at <= now.getTime() && now.getTime() - at < REMINDER_LOOKBACK_MINUTES * 60_000;
    });
    if (doses.length === 0) continue;

    const { rows: claimed } = await db.query<{ dose_id: string }>(
      `INSERT INTO dose_reminder_emails (user_id, dose_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING RETURNING dose_id`,
      [user.id, doses.map((d) => d.id)],
    );
    const fresh = new Set(claimed.map((r) => r.dose_id));
    const due = doses.filter((d) => fresh.has(d.id));
    if (due.length === 0) continue;

    const time = timeIn(due[0]!.scheduledAt, user.time_zone);
    const names = due.map((d) => [d.medicineName, d.strength, d.doseAmount ? `(${d.doseAmount})` : null].filter(Boolean).join(' '));
    const content = brandedEmail({
      heading: `Time for your medicine (${time})`,
      paragraphs: [
        `Hello ${user.full_name},`,
        due.length === 1 ? 'It’s time to take this medicine:' : `It’s time to take these ${due.length} medicines:`,
        ...names.map((n) => `• ${n}`),
        ...due.flatMap((d) => (d.instructions ? [`${d.medicineName}: ${d.instructions}`] : [])),
        'Open Carevia to mark it as taken or skipped. This email is only a reminder: it doesn’t mark anything for you.',
      ],
      footer: 'You get these emails because you turned on reminder emails in Carevia (Reminders). Turn them off there at any time. Carevia does not give medical advice.',
    });
    try {
      await mailer.send({ to: user.email, subject: `Carevia reminder: ${due.length === 1 ? due[0]!.medicineName : `${due.length} medicines`} at ${time}`, ...content });
      sent++;
    } catch (error) {
      console.error(`[carevia] reminder email was not sent: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return sent + (await sendCaregiverReminderEmails(db, mailer, now));
}

/**
 * The same, for caregivers who turned reminder emails on: an email at each of
 * the patient's dose times that isn't marked yet, if the patient shares
 * today's doses with them ("See today's doses"). Medicine names are included
 * only if the patient also shares their medicines. Each (caregiver, dose) is
 * claimed in dose_reminder_emails first, so it is never emailed twice.
 */
async function sendCaregiverReminderEmails(db: Db, mailer: Mailer, now: Date): Promise<number> {
  let links;
  try {
    ({ rows: links } = await db.query<{
      caregiver_id: string;
      email: string;
      caregiver_name: string;
      time_zone: string;
      patient_user_id: string;
      patient_name: string;
      show_names: boolean;
    }>(
      `SELECT u.id AS caregiver_id, u.email, l.caregiver_name, u.time_zone, l.patient_user_id, l.patient_name,
              coalesce((l.permissions ->> 'viewMedicines')::boolean, false) AS show_names
         FROM email_preferences p
         JOIN users u ON u.id = p.user_id
         JOIN care_links l ON l.caregiver_user_id = u.id AND l.status = 'active'
         JOIN users patient ON patient.id = l.patient_user_id AND patient.status = 'active'
        WHERE p.dose_reminders AND u.status = 'active'
          AND coalesce((l.permissions ->> 'viewTodayDoses')::boolean, false)`,
    ));
  } catch (error) {
    if (missingTable(error)) return 0;
    throw error;
  }

  let sent = 0;
  for (const link of links) {
    const doses = (await patientTodayDoses(db, link.patient_user_id, now)).filter((d) => {
      const at = new Date(d.scheduledAt).getTime();
      return !d.record && at <= now.getTime() && now.getTime() - at < REMINDER_LOOKBACK_MINUTES * 60_000;
    });
    if (doses.length === 0) continue;

    // Keyed by patient too, so the same dose id of two patients can't clash.
    const key = (doseId: string) => `care:${link.patient_user_id}:${doseId}`;
    const { rows: claimed } = await db.query<{ dose_id: string }>(
      `INSERT INTO dose_reminder_emails (user_id, dose_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING RETURNING dose_id`,
      [link.caregiver_id, doses.map((d) => key(d.id))],
    );
    const fresh = new Set(claimed.map((r) => r.dose_id));
    const due = doses.filter((d) => fresh.has(key(d.id)));
    if (due.length === 0) continue;

    const first = link.patient_name.split(' ')[0] || link.patient_name;
    const time = timeIn(due[0]!.scheduledAt, link.time_zone);
    const names = due.map((d) => [d.medicineName, d.strength, d.doseAmount ? `(${d.doseAmount})` : null].filter(Boolean).join(' '));
    const content = brandedEmail({
      heading: `Time for ${first}'s medicine (${time})`,
      paragraphs: [
        `Hello ${link.caregiver_name},`,
        link.show_names
          ? due.length === 1
            ? `It’s time for ${first} to take this medicine:`
            : `It’s time for ${first} to take these ${due.length} medicines:`
          : `It’s time for ${first} to take ${due.length === 1 ? 'a medicine' : `${due.length} medicines`}.`,
        ...(link.show_names ? names.map((n) => `• ${n}`) : []),
        'Please help them take it. In Carevia you can see whether it has been marked, and mark it if they allowed you to.',
      ],
      footer: `You get these emails because you turned on reminder emails in Carevia and ${link.patient_name} shares their doses with you. Turn them off in Reminders at any time. Carevia does not give medical advice.`,
    });
    try {
      await mailer.send({ to: link.email, subject: `Carevia: time for ${first}'s medicine at ${time}`, ...content });
      sent++;
    } catch (error) {
      console.error(`[carevia] caregiver reminder email was not sent: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return sent;
}

/** Runs sendDueReminderEmails every minute. Returns a function that stops it. */
export function startReminderEmails(db: Db, mailer: Mailer): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    sendDueReminderEmails(db, mailer)
      .catch((error: unknown) => console.error(`[carevia] reminder email check failed: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => {
        running = false;
      });
  };
  const timer = setInterval(tick, REMINDER_CHECK_MS);
  timer.unref();
  return () => clearInterval(timer);
}

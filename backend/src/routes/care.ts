import { randomInt, randomUUID } from 'node:crypto';

import { Router } from 'express';

import type { Db, Queryable } from '../db.js';
import { doseStatus, dosesForDay } from '../domain/doses.js';
import {
  toCareEvent,
  toCareLink,
  toDoseLogEntry,
  toMedicine,
  toRecord,
  toSchedule,
  type CareLink,
  type CarePermissions,
  type ScheduledDose,
} from '../domain/types.js';
import { zonedIsoDate, zonedParts } from '../domain/zoned-time.js';
import { brandedEmail, sendInBackground, type Mailer } from '../email.js';
import { currentUser, type AuthedUser } from '../http/auth.js';
import { ApiError } from '../http/errors.js';
import { withTables } from '../http/one-time-code.js';
import { careDetailsBody, carePermissions, codeBody, doseActionBody, inviteBody, medicineInput, uuidParam } from '../http/schemas.js';
import type { Uploads } from '../uploads.js';
import { setAccountType } from './auth.js';
import { loadProfileRow } from './profile.js';
import { z } from 'zod';

/**
 * Caregiver access. The server, not the app, decides what a caregiver may see:
 * - Only the patient can invite, change permissions or remove access, or
 *   change the name and relationship they gave a caregiver (not the email,
 *   which the invitation is bound to).
 * - An invitation works once, only for the invited email, and expires after 7 days.
 * - A caregiver only receives data for permissions the patient turned on;
 *   anything not shared is never sent (returned as null).
 * - A caregiver can only mark today's due or missed doses, if allowed, and
 *   can only undo their own records.
 * - Every change is written to the access history the patient can see.
 */

const INVITE_VALID_DAYS = 7;
const CODE_LENGTH = 6;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PERMISSION_LABELS: Record<keyof CarePermissions, string> = {
  viewMedicines: 'See my medicines and prescriptions',
  viewTodayDoses: "See today's doses",
  recordDoses: 'Mark doses for me',
  viewHealthInfo: 'See my health information',
};

const careError = (status: number, message: string) => new ApiError(status, 'care_error', message);
const NO_ACCESS = 'You no longer have access to this person’s information.';
const normaliseCode = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();

function newCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** '8:05 PM' in the patient's time zone, for history descriptions. */
function clock(at: string, timeZone: string): string {
  const p = zonedParts(new Date(at), timeZone);
  const h = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${h}:${String(p.minute).padStart(2, '0')} ${p.hour < 12 ? 'AM' : 'PM'}`;
}

async function logEvent(db: Queryable, link: CareLink, type: string, description: string) {
  await db.query(`INSERT INTO care_events (id, link_id, patient_user_id, type, description) VALUES ($1, $2, $3, $4, $5)`, [
    randomUUID(),
    link.id,
    link.patientUserId,
    type,
    description,
  ]);
}

async function update(db: Queryable, id: string, sets: string, params: unknown[]): Promise<CareLink> {
  const { rows } = await db.query(`UPDATE care_links SET ${sets}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...params]);
  return toCareLink(rows[0]!);
}

/** Pending invitations past their expiry become 'expired' the next time they are looked at. */
async function expireIfNeeded(db: Queryable, link: CareLink): Promise<CareLink> {
  if (link.status !== 'pending' || new Date(link.inviteExpiresAt).getTime() > Date.now()) return link;
  const expired = await update(db, link.id, `status = 'expired', invite_code = NULL`, []);
  await logEvent(db, expired, 'cancelled', 'The invitation expired without being accepted.');
  return expired;
}

async function ownLink(db: Queryable, patient: AuthedUser, linkId: string): Promise<CareLink> {
  const { rows } = await db.query(`SELECT * FROM care_links WHERE id = $1 AND patient_user_id = $2`, [uuidParam.parse(linkId), patient.id]);
  if (!rows[0]) throw careError(404, 'This caregiver could not be found.');
  return expireIfNeeded(db, toCareLink(rows[0]));
}

async function caregiverLink(db: Queryable, caregiver: AuthedUser, linkId: string): Promise<CareLink> {
  const parsed = uuidParam.safeParse(linkId);
  if (!parsed.success) throw careError(403, NO_ACCESS);
  const { rows } = await db.query(`SELECT * FROM care_links WHERE id = $1 AND caregiver_user_id = $2 AND status = 'active'`, [
    parsed.data,
    caregiver.id,
  ]);
  if (!rows[0]) throw careError(403, NO_ACCESS);
  return toCareLink(rows[0]);
}

/** A pending invitation by its code, for any signed-in or new account. */
export async function findPendingInvite(db: Queryable, rawCode: string): Promise<CareLink> {
  const code = normaliseCode(rawCode);
  const { rows } = code.length === CODE_LENGTH ? await db.query(`SELECT * FROM care_links WHERE invite_code = $1`, [code]) : { rows: [] };
  if (!rows[0]) throw careError(404, 'This code is not valid. Check it and try again.');
  const link = await expireIfNeeded(db, toCareLink(rows[0]));
  if (link.status !== 'pending') throw careError(410, 'This invitation has expired. Ask for a new one.');
  return link;
}

/** The invitation becomes active for this caregiver. */
export async function activateInvite(db: Queryable, pending: CareLink, caregiverUserId: string): Promise<CareLink> {
  const next = await update(db, pending.id, `status = 'active', caregiver_user_id = $2, invite_code = NULL, accepted_at = now()`, [
    caregiverUserId,
  ]);
  await logEvent(db, next, 'accepted', `${next.caregiverName} accepted your invitation.`);
  return next;
}

export const ONE_PERSON_MESSAGE =
  'A caregiver account helps one person, and you already help someone. To help someone else, they need to remove you first, or you can stop helping from Profile.';

/** A caregiver account helps one person only. */
async function ensureCanTakePerson(db: Queryable, caregiver: AuthedUser): Promise<void> {
  if (caregiver.accountType !== 'caregiver') return;
  const { rows } = await db.query(`SELECT 1 FROM care_links WHERE caregiver_user_id = $1 AND status = 'active' LIMIT 1`, [caregiver.id]);
  if (rows[0]) throw careError(409, ONE_PERSON_MESSAGE);
}

async function pendingByCode(db: Queryable, caregiver: AuthedUser, rawCode: string): Promise<CareLink> {
  const link = await findPendingInvite(db, rawCode);
  if (link.patientUserId === caregiver.id) throw careError(403, 'You cannot accept your own invitation.');
  if (link.caregiverEmail.toLowerCase() !== caregiver.email.toLowerCase()) {
    throw careError(403, 'This invitation was sent to a different email address. Sign in with that account to accept it.');
  }
  return link;
}

/** Today's planned doses of a patient, in the patient's own time zone. */
export async function patientTodayDoses(db: Queryable, patientUserId: string, now: Date): Promise<ScheduledDose[]> {
  const [user, meds, schedules, log] = await Promise.all([
    db.query<{ time_zone: string }>(`SELECT time_zone FROM users WHERE id = $1`, [patientUserId]),
    db.query(`SELECT * FROM medicines WHERE user_id = $1 AND status = 'active'`, [patientUserId]),
    db.query(`SELECT * FROM schedules WHERE user_id = $1`, [patientUserId]),
    db.query(`SELECT * FROM dose_log WHERE user_id = $1`, [patientUserId]),
  ]);
  const timeZone = user.rows[0]?.time_zone ?? 'UTC';
  const medicines = new Map(meds.rows.map(toMedicine).map((m) => [m.id, m]));
  const records = new Map(log.rows.map(toDoseLogEntry).map((e) => [e.doseId, toRecord(e)]));
  return dosesForDay(zonedIsoDate(now, timeZone), timeZone, schedules.rows.map(toSchedule), medicines, records);
}

async function patientTimeZone(db: Queryable, patientUserId: string): Promise<string> {
  const { rows } = await db.query<{ time_zone: string }>(`SELECT time_zone FROM users WHERE id = $1`, [patientUserId]);
  return rows[0]?.time_zone ?? 'UTC';
}

/** Days of upcoming doses sent to a caregiver's phone for reminders (today included). */
export const CARE_REMINDER_DAYS = 7;

const addDays = (isoDay: string, days: number) => {
  const d = new Date(`${isoDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The patient's planned doses from today for `days` days, in the patient's time zone. */
async function patientUpcomingDoses(db: Queryable, patientUserId: string, now: Date, days: number): Promise<ScheduledDose[]> {
  const [user, meds, schedules, log] = await Promise.all([
    db.query<{ time_zone: string }>(`SELECT time_zone FROM users WHERE id = $1`, [patientUserId]),
    db.query(`SELECT * FROM medicines WHERE user_id = $1 AND status = 'active'`, [patientUserId]),
    db.query(`SELECT * FROM schedules WHERE user_id = $1`, [patientUserId]),
    db.query(`SELECT * FROM dose_log WHERE user_id = $1`, [patientUserId]),
  ]);
  const timeZone = user.rows[0]?.time_zone ?? 'UTC';
  const medicines = new Map(meds.rows.map(toMedicine).map((m) => [m.id, m]));
  const records = new Map(log.rows.map(toDoseLogEntry).map((e) => [e.doseId, toRecord(e)]));
  const today = zonedIsoDate(now, timeZone);
  const all: ScheduledDose[] = [];
  for (let i = 0; i < days; i++) all.push(...dosesForDay(addDays(today, i), timeZone, schedules.rows.map(toSchedule), medicines, records));
  return all;
}

const withLeaveTables = <T>(run: () => Promise<T>) => withTables('11-leave-requests-and-admin-reset.sql', 'Asking to stop helping', run);

const withSuggestionTables = <T>(run: () => Promise<T>) => withTables('10-caregiver-accounts.sql', 'Caregiver suggestions', run);

type SuggestionRow = Record<string, unknown>;

/** A suggestion as the app sees it. The photo is served from .../photo to the patient and the caregiver who sent it. */
function toSuggestion(r: SuggestionRow, photoBase: string) {
  return {
    id: String(r.id),
    linkId: String(r.link_id),
    caregiverName: String(r.caregiver_name),
    kind: r.kind as 'medicine' | 'prescription',
    medicine: r.kind === 'medicine' ? r.payload : null,
    notes: r.kind === 'prescription' ? ((r.payload as { notes?: string | null })?.notes ?? null) : null,
    photoUri: r.image_file ? `${photoBase}/${String(r.id)}/photo` : null,
    status: r.status as 'pending' | 'kept' | 'removed',
    createdAt: new Date(String(r.created_at)).toISOString(),
    decidedAt: r.decided_at ? new Date(String(r.decided_at)).toISOString() : null,
  };
}

const suggestNotesBody = z.object({ notes: z.string().trim().max(500).optional().transform((v) => (v ? v : null)) });

export function careRoutes(db: Db, mailer: Mailer, uploads: Uploads): Router {
  const router = Router();

  /** Best effort, in the background: a failed email never undoes a decision. */
  async function emailTo(userId: string | null, subject: string, heading: string, paragraphs: string[], greeting: string) {
    if (!mailer.configured || !userId) return;
    const { rows } = await db.query<{ email: string }>(`SELECT email FROM users WHERE id = $1 AND status = 'active'`, [userId]);
    if (!rows[0]) return;
    const content = brandedEmail({ heading, paragraphs: [`Hello ${greeting},`, ...paragraphs] });
    sendInBackground(mailer, { to: rows[0].email, subject, ...content }, 'Caregiver change');
  }
  const emailPatient = (link: CareLink, subject: string, paragraphs: string[]) =>
    emailTo(link.patientUserId, subject, subject, paragraphs, link.patientName).catch(() => undefined);
  const emailCaregiver = (link: CareLink, subject: string, paragraphs: string[]) =>
    emailTo(link.caregiverUserId, subject, subject, paragraphs, link.caregiverName).catch(() => undefined);

  // ---------- Patient side ----------

  router.get('/links', async (req, res) => {
    const patient = currentUser(req);
    const { rows } = await db.query(`SELECT * FROM care_links WHERE patient_user_id = $1 ORDER BY created_at DESC`, [patient.id]);
    const links = [];
    for (const row of rows) links.push(await expireIfNeeded(db, toCareLink(row)));
    res.json(links);
  });

  router.post('/links', async (req, res) => {
    const patient = currentUser(req);
    if (patient.accountType === 'caregiver') {
      throw careError(403, 'Caregiver accounts help someone else, so they cannot invite caregivers.');
    }
    const input = inviteBody.parse(req.body);
    if (input.caregiverEmail === patient.email.toLowerCase()) throw careError(400, 'You cannot invite yourself.');

    const { rows } = await db.query(
      `SELECT * FROM care_links WHERE patient_user_id = $1 AND lower(caregiver_email) = $2 AND status IN ('pending', 'active')`,
      [patient.id, input.caregiverEmail],
    );
    for (const row of rows) {
      const link = await expireIfNeeded(db, toCareLink(row));
      if (link.status === 'active') throw careError(409, 'This person is already one of your caregivers.');
      if (link.status === 'pending') throw careError(409, 'You have already invited this person. You can share the same code again.');
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const link = await db.transaction(async (tx) => {
          const result = await tx.query(
            `INSERT INTO care_links (id, patient_user_id, patient_name, caregiver_name, relationship, caregiver_email,
                                     invite_code, invite_expires_at, status, permissions)
             VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8), 'pending', $9::jsonb) RETURNING *`,
            [
              randomUUID(),
              patient.id,
              patient.fullName,
              input.caregiverName,
              input.relationship,
              input.caregiverEmail,
              newCode(),
              INVITE_VALID_DAYS,
              JSON.stringify(input.permissions),
            ],
          );
          const created = toCareLink(result.rows[0]!);
          await logEvent(tx, created, 'invited', `You invited ${created.caregiverName} (${created.caregiverEmail}).`);
          return created;
        });
        if (link.inviteCode) {
          const content = brandedEmail({
            heading: `${patient.fullName} invited you to Carevia`,
            paragraphs: [
              `Hello ${link.caregiverName},`,
              `${patient.fullName} would like you to help with their medicines in Carevia. Install the Carevia app, tap “Create account”, choose “I was invited” and enter the code below. Your account is made for this email address.`,
              `The code works for ${INVITE_VALID_DAYS} days. If you don’t know ${patient.fullName}, you can ignore this email.`,
            ],
            highlight: { label: 'Invitation code', value: link.inviteCode },
          });
          sendInBackground(mailer, { to: link.caregiverEmail, subject: `${patient.fullName} invited you to Carevia`, ...content }, 'Caregiver invitation');
        }
        res.status(201).json(link);
        return;
      } catch (error) {
        // A clash with an existing code: try a new one.
        if (!(typeof error === 'object' && error && 'code' in error && error.code === '23505')) throw error;
      }
    }
    throw new ApiError(500, 'server_error', 'The invitation could not be created. Please try again.');
  });

  router.put('/links/:id/permissions', async (req, res) => {
    const patient = currentUser(req);
    const permissions = carePermissions.parse(req.body);
    const link = await db.transaction(async (tx) => {
      const current = await ownLink(tx, patient, String(req.params.id));
      if (current.status !== 'pending' && current.status !== 'active') {
        throw careError(409, 'This caregiver no longer has access, so there is nothing to change.');
      }
      const changes = (Object.keys(PERMISSION_LABELS) as (keyof CarePermissions)[])
        .filter((k) => current.permissions[k] !== permissions[k])
        .map((k) => `${permissions[k] ? 'allowed' : 'stopped'} “${PERMISSION_LABELS[k]}”`);
      const next = await update(tx, current.id, `permissions = $2::jsonb`, [JSON.stringify(permissions)]);
      if (changes.length) await logEvent(tx, next, 'permissions_changed', `You ${changes.join(', ')}.`);
      return next;
    });
    res.json(link);
  });

  // The patient's own labels for the caregiver. Not an access change, so it is
  // not written to the access history; the caregiver's email cannot change.
  router.put('/links/:id/details', async (req, res) => {
    const patient = currentUser(req);
    const input = careDetailsBody.parse(req.body);
    const link = await db.transaction(async (tx) => {
      const current = await ownLink(tx, patient, String(req.params.id));
      if (current.status !== 'pending' && current.status !== 'active') {
        throw careError(409, 'This caregiver no longer has access, so their details cannot be changed.');
      }
      return update(tx, current.id, `caregiver_name = $2, relationship = $3`, [input.caregiverName, input.relationship]);
    });
    res.json(link);
  });

  router.post('/links/:id/revoke', async (req, res) => {
    const patient = currentUser(req);
    const link = await db.transaction(async (tx) => {
      const current = await ownLink(tx, patient, String(req.params.id));
      if (current.status === 'pending') {
        const next = await update(tx, current.id, `status = 'cancelled', invite_code = NULL`, []);
        await logEvent(tx, next, 'cancelled', 'You cancelled the invitation.');
        return next;
      }
      if (current.status === 'active') {
        const next = await update(tx, current.id, `status = 'revoked'`, []);
        await logEvent(tx, next, 'revoked', `You removed ${current.caregiverName}’s access.`);
        return next;
      }
      return current;
    });
    res.json(link);
  });

  /** Patient: approve a caregiver's request to stop helping. The connection ends. */
  router.post('/links/:id/leave/approve', async (req, res) => {
    const patient = currentUser(req);
    const link = await db.transaction(async (tx) => {
      const current = await ownLink(tx, patient, String(req.params.id));
      if (current.status !== 'active' || !current.leaveRequestedAt) throw careError(409, 'There is no request to stop helping to approve.');
      const next = await update(tx, current.id, `status = 'left', leave_requested_at = NULL`, []);
      await logEvent(tx, next, 'left', `You approved ${next.caregiverName}’s request to stop helping. They no longer have access.`);
      return next;
    });
    await emailCaregiver(link, `${link.patientName} approved your request`, [
      `${link.patientName} approved your request to stop helping. You no longer see their information or get their reminders.`,
    ]);
    res.json(link);
  });

  /** Patient: ask the caregiver to keep helping. Nothing changes. */
  router.post('/links/:id/leave/decline', async (req, res) => {
    const patient = currentUser(req);
    const link = await db.transaction(async (tx) => {
      const current = await ownLink(tx, patient, String(req.params.id));
      if (current.status !== 'active' || !current.leaveRequestedAt) throw careError(409, 'There is no request to stop helping.');
      const next = await update(tx, current.id, `leave_requested_at = NULL`, []);
      await logEvent(tx, next, 'leave_declined', `You asked ${next.caregiverName} to keep helping.`);
      return next;
    });
    await emailCaregiver(link, `${link.patientName} would like you to keep helping`, [
      `${link.patientName} asked you to keep helping with their medicines, so you are still their caregiver in Carevia.`,
      'If you still want to stop, talk to them, and ask again in Carevia.',
    ]);
    res.json(link);
  });

  router.get('/links/:id/events', async (req, res) => {
    const link = await ownLink(db, currentUser(req), String(req.params.id));
    const { rows } = await db.query(`SELECT * FROM care_events WHERE link_id = $1 ORDER BY at DESC, id`, [link.id]);
    res.json(rows.map(toCareEvent));
  });

  // ---------- Caregiver side ----------

  router.get('/caring', async (req, res) => {
    const { rows } = await db.query(
      `SELECT * FROM care_links WHERE caregiver_user_id = $1 AND status = 'active' ORDER BY lower(patient_name)`,
      [currentUser(req).id],
    );
    res.json(rows.map(toCareLink));
  });

  router.post('/invites/preview', async (req, res) => {
    const caregiver = currentUser(req);
    await ensureCanTakePerson(db, caregiver);
    const link = await pendingByCode(db, caregiver, codeBody.parse(req.body).code);
    res.json({ linkId: link.id, patientName: link.patientName, permissions: link.permissions, expiresAt: link.inviteExpiresAt });
  });

  router.post('/invites/accept', async (req, res) => {
    const caregiver = currentUser(req);
    const { code } = codeBody.parse(req.body);
    const link = await db.transaction(async (tx) => {
      await ensureCanTakePerson(tx, caregiver);
      const pending = await pendingByCode(tx, caregiver, code);
      return activateInvite(tx, pending, caregiver.id);
    });
    // An account that only helps others (no medicines, no caregivers of its own) becomes a caregiver account.
    if (caregiver.accountType === 'patient') {
      const { rows } = await db.query<{ own: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM medicines WHERE user_id = $1)
             OR EXISTS (SELECT 1 FROM care_links WHERE patient_user_id = $1 AND status IN ('pending', 'active')) AS own`,
        [caregiver.id],
      );
      if (!rows[0]?.own) await setAccountType(db, caregiver.id, 'caregiver').catch(() => undefined);
    }
    res.json(link);
  });

  router.post('/invites/decline', async (req, res) => {
    const caregiver = currentUser(req);
    const { code } = codeBody.parse(req.body);
    await db.transaction(async (tx) => {
      const pending = await pendingByCode(tx, caregiver, code);
      const next = await update(tx, pending.id, `status = 'declined', invite_code = NULL`, []);
      await logEvent(tx, next, 'declined', `${next.caregiverName} declined your invitation.`);
    });
    res.status(204).end();
  });

  /**
   * The caregiver asks to stop helping. The patient decides: the connection
   * stays active (reminders and access included) until the patient approves,
   * and the patient is told by email.
   */
  router.post('/caring/:id/leave', async (req, res) => {
    const caregiver = currentUser(req);
    const link = await db.transaction(async (tx) => {
      const current = await caregiverLink(tx, caregiver, String(req.params.id));
      if (current.leaveRequestedAt) return current;
      const next = await withLeaveTables(() => update(tx, current.id, `leave_requested_at = now()`, []));
      await logEvent(tx, next, 'leave_requested', `${next.caregiverName} asked to stop being your caregiver. It waits for your approval.`);
      return next;
    });
    await emailPatient(link, `${link.caregiverName} wants to stop being your caregiver`, [
      `${link.caregiverName} asked to stop helping you with your medicines in Carevia.`,
      'Nothing changes until you decide. Open Carevia → Profile → Caregivers to approve it, or to ask them to keep helping.',
    ]);
    res.status(202).json(link);
  });

  /** The caregiver changes their mind before the patient decides. */
  router.post('/caring/:id/leave/cancel', async (req, res) => {
    const caregiver = currentUser(req);
    const link = await db.transaction(async (tx) => {
      const current = await caregiverLink(tx, caregiver, String(req.params.id));
      if (!current.leaveRequestedAt) return current;
      const next = await update(tx, current.id, `leave_requested_at = NULL`, []);
      await logEvent(tx, next, 'leave_declined', `${next.caregiverName} decided to keep helping you.`);
      return next;
    });
    res.json(link);
  });

  /** Everything the caregiver may see. Sections the patient has not shared are null and never queried. */
  router.get('/caring/:id/view', async (req, res) => {
    const link = await caregiverLink(db, currentUser(req), String(req.params.id));
    const p = link.permissions;
    const now = new Date();
    const [medicines, schedules, prescriptions, todayDoses, profile] = await Promise.all([
      p.viewMedicines
        ? db.query(`SELECT * FROM medicines WHERE user_id = $1 AND status = 'active' ORDER BY lower(name)`, [link.patientUserId])
        : null,
      p.viewMedicines
        ? db.query(
            `SELECT s.* FROM schedules s JOIN medicines m ON m.id = s.medicine_id
              WHERE s.user_id = $1 AND m.status = 'active' ORDER BY s.created_at`,
            [link.patientUserId],
          )
        : null,
      p.viewMedicines
        ? db.query(`SELECT id, doctor_name, issued_date, notes, created_at FROM prescriptions WHERE user_id = $1 ORDER BY created_at DESC`, [
            link.patientUserId,
          ])
        : null,
      p.viewTodayDoses ? patientTodayDoses(db, link.patientUserId, now) : null,
      p.viewHealthInfo ? loadProfileRow(db, link.patientUserId) : null,
    ]);
    const upcomingDoses = p.viewTodayDoses ? await patientUpcomingDoses(db, link.patientUserId, now, CARE_REMINDER_DAYS) : null;
    res.json({
      link,
      medicines: medicines ? medicines.rows.map(toMedicine) : null,
      // The times set for each medicine, as the patient set them.
      schedules: schedules ? schedules.rows.map(toSchedule) : null,
      // The patient's prescriptions (shared with "See my medicines"); photos from .../prescriptions/:id/photo.
      prescriptions: prescriptions
        ? prescriptions.rows.map((r) => ({
            id: String(r.id),
            imageUri: `/care/caring/${link.id}/prescriptions/${String(r.id)}/photo`,
            doctorName: (r.doctor_name as string | null) ?? null,
            issuedDate: (r.issued_date as string | null) ?? null,
            notes: (r.notes as string | null) ?? null,
            createdAt: new Date(String(r.created_at)).toISOString(),
          }))
        : null,
      todayDoses,
      // For reminders on the caregiver's phone: planned doses from today for CARE_REMINDER_DAYS days.
      upcomingDoses,
      health: profile ? { bloodGroup: profile.blood_group, allergies: profile.allergies, notes: profile.health_notes } : null,
    });
  });

  /** A prescription photo of the person, if they share their medicines. */
  router.get('/caring/:id/prescriptions/:prescriptionId/photo', async (req, res) => {
    const link = await caregiverLink(db, currentUser(req), String(req.params.id));
    if (!link.permissions.viewMedicines) throw careError(403, 'This person does not share their medicines and prescriptions with you.');
    const id = uuidParam.safeParse(String(req.params.prescriptionId));
    const { rows } = id.success
      ? await db.query(`SELECT image_file, image_type FROM prescriptions WHERE id = $1 AND user_id = $2`, [id.data, link.patientUserId])
      : { rows: [] };
    if (!rows[0]) throw careError(404, 'This prescription could not be found.');
    uploads.send(res, String(rows[0].image_file), String(rows[0].image_type));
  });

  router.put('/caring/:id/doses/:doseId', async (req, res) => {
    const caregiver = currentUser(req);
    const { action } = doseActionBody.parse(req.body);
    await db.transaction(async (tx) => {
      const link = await caregiverLink(tx, caregiver, String(req.params.id));
      if (!link.permissions.recordDoses || !link.permissions.viewTodayDoses) {
        throw careError(403, 'You are not allowed to mark doses for this person.');
      }
      const now = new Date();
      const dose = (await patientTodayDoses(tx, link.patientUserId, now)).find((d) => d.id === req.params.doseId);
      if (!dose) throw careError(404, 'This dose could not be found for today.');
      if (dose.record) throw careError(409, 'This dose has already been marked.');
      const status = doseStatus(dose, now);
      if (status !== 'due' && status !== 'missed') throw careError(409, 'Only doses that are due or missed can be marked.');
      await tx.query(
        `INSERT INTO dose_log (user_id, dose_id, medicine_id, schedule_id, medicine_name, strength, dose_amount, scheduled_at,
                               action, recorded_at, recorded_by_role, recorded_by_user_id, recorded_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), 'caregiver', $10, $11)`,
        [
          link.patientUserId,
          dose.id,
          dose.medicineId,
          dose.scheduleId,
          dose.medicineName,
          dose.strength,
          dose.doseAmount,
          dose.scheduledAt,
          action,
          caregiver.id,
          link.caregiverName,
        ],
      );
      const tz = await patientTimeZone(tx, link.patientUserId);
      await logEvent(tx, link, 'dose_recorded', `${link.caregiverName} marked ${dose.medicineName} (${clock(dose.scheduledAt, tz)}) as ${action}.`);
    });
    res.status(204).end();
  });

  router.delete('/caring/:id/doses/:doseId', async (req, res) => {
    const caregiver = currentUser(req);
    await db.transaction(async (tx) => {
      const link = await caregiverLink(tx, caregiver, String(req.params.id));
      if (!link.permissions.recordDoses) throw careError(403, 'You are not allowed to change doses for this person.');
      const dose = (await patientTodayDoses(tx, link.patientUserId, new Date())).find((d) => d.id === req.params.doseId);
      if (!dose?.record) throw careError(404, 'There is nothing to undo for this dose.');
      if (dose.record.recordedBy.userId !== caregiver.id) throw careError(403, 'You can only undo doses that you marked yourself.');
      await tx.query(`DELETE FROM dose_log WHERE user_id = $1 AND dose_id = $2`, [link.patientUserId, dose.id]);
      const tz = await patientTimeZone(tx, link.patientUserId);
      await logEvent(tx, link, 'dose_recorded', `${link.caregiverName} undid their record for ${dose.medicineName} (${clock(dose.scheduledAt, tz)}).`);
    });
    res.status(204).end();
  });

  // ---------- Suggestions: a caregiver proposes, the patient decides ----------

  async function suggestionForCaregiver(caregiverId: string, id: string) {
    const parsed = uuidParam.safeParse(id);
    if (!parsed.success) throw careError(404, 'This suggestion could not be found.');
    const { rows } = await withSuggestionTables(() =>
      db.query(`SELECT * FROM care_suggestions WHERE id = $1 AND caregiver_user_id = $2`, [parsed.data, caregiverId]),
    );
    if (!rows[0]) throw careError(404, 'This suggestion could not be found.');
    return rows[0];
  }

  async function suggestionForPatient(patientId: string, id: string) {
    const parsed = uuidParam.safeParse(id);
    if (!parsed.success) throw careError(404, 'This suggestion could not be found.');
    const { rows } = await withSuggestionTables(() =>
      db.query(`SELECT * FROM care_suggestions WHERE id = $1 AND patient_user_id = $2`, [parsed.data, patientId]),
    );
    if (!rows[0]) throw careError(404, 'This suggestion could not be found.');
    return rows[0];
  }

  /** Caregiver: suggest a medicine. Needs "See my medicines". The patient keeps or removes it. */
  router.post('/caring/:id/suggestions/medicine', async (req, res) => {
    const caregiver = currentUser(req);
    const link = await caregiverLink(db, caregiver, String(req.params.id));
    if (!link.permissions.viewMedicines) throw careError(403, 'You can suggest medicines once this person lets you see their medicines.');
    const input = medicineInput.parse(req.body?.input ?? req.body);
    const row = await withSuggestionTables(() =>
      db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO care_suggestions (id, link_id, patient_user_id, caregiver_user_id, caregiver_name, kind, payload)
           VALUES ($1, $2, $3, $4, $5, 'medicine', $6::jsonb) RETURNING *`,
          [randomUUID(), link.id, link.patientUserId, caregiver.id, link.caregiverName, JSON.stringify(input)],
        );
        await logEvent(tx, link, 'suggested', `${link.caregiverName} suggested the medicine ${input.name}. It waits for your approval.`);
        return rows[0]!;
      }),
    );
    res.status(201).json(toSuggestion(row, '/care/caring/suggestions'));
  });

  /** Caregiver: send a prescription photo. The patient keeps it (it becomes their prescription) or removes it. */
  router.post('/caring/:id/suggestions/prescription', uploads.single, async (req, res) => {
    const caregiver = currentUser(req);
    const link = await caregiverLink(db, caregiver, String(req.params.id));
    if (!link.permissions.viewMedicines) {
      throw careError(403, 'You can send prescriptions once this person lets you see their medicines.');
    }
    const { notes } = suggestNotesBody.parse(req.body ?? {});
    const saved = await uploads.save(req.file);
    try {
      const row = await withSuggestionTables(() =>
        db.transaction(async (tx) => {
          const { rows } = await tx.query(
            `INSERT INTO care_suggestions (id, link_id, patient_user_id, caregiver_user_id, caregiver_name, kind, payload, image_file, image_type)
             VALUES ($1, $2, $3, $4, $5, 'prescription', $6::jsonb, $7, $8) RETURNING *`,
            [randomUUID(), link.id, link.patientUserId, caregiver.id, link.caregiverName, JSON.stringify({ notes }), saved.fileName, saved.type],
          );
          await logEvent(tx, link, 'suggested', `${link.caregiverName} sent a prescription photo. It waits for your approval.`);
          return rows[0]!;
        }),
      );
      res.status(201).json(toSuggestion(row, '/care/caring/suggestions'));
    } catch (error) {
      await uploads.remove(saved.fileName);
      throw error;
    }
  });

  /** Caregiver: what they sent for this person, and what the patient decided. */
  router.get('/caring/:id/suggestions', async (req, res) => {
    const caregiver = currentUser(req);
    const link = await caregiverLink(db, caregiver, String(req.params.id));
    const { rows } = await withSuggestionTables(() =>
      db.query(`SELECT * FROM care_suggestions WHERE link_id = $1 AND caregiver_user_id = $2 ORDER BY created_at DESC LIMIT 50`, [
        link.id,
        caregiver.id,
      ]),
    );
    res.json(rows.map((r) => toSuggestion(r, '/care/caring/suggestions')));
  });

  router.get('/caring/suggestions/:id/photo', async (req, res) => {
    const row = await suggestionForCaregiver(currentUser(req).id, String(req.params.id));
    if (!row.image_file || row.status !== 'pending') throw careError(404, 'This photo is no longer available.');
    uploads.send(res, String(row.image_file), String(row.image_type));
  });

  /** Patient: suggestions waiting for a decision. */
  router.get('/suggestions', async (req, res) => {
    const { rows } = await withSuggestionTables(() =>
      db.query(
        `SELECT s.* FROM care_suggestions s JOIN care_links l ON l.id = s.link_id
          WHERE s.patient_user_id = $1 AND s.status = 'pending' ORDER BY s.created_at DESC`,
        [currentUser(req).id],
      ),
    );
    res.json(rows.map((r) => toSuggestion(r, '/care/suggestions')));
  });

  router.get('/suggestions/:id/photo', async (req, res) => {
    const row = await suggestionForPatient(currentUser(req).id, String(req.params.id));
    if (!row.image_file || row.status !== 'pending') throw careError(404, 'This photo is no longer available.');
    uploads.send(res, String(row.image_file), String(row.image_type));
  });

  /** Patient: keep it. A medicine is added to their medicines; a photo becomes their prescription. */
  router.post('/suggestions/:id/keep', async (req, res) => {
    const patient = currentUser(req);
    const result = await db.transaction(async (tx) => {
      const { rows } = await withSuggestionTables(() =>
        tx.query(`SELECT * FROM care_suggestions WHERE id = $1 AND patient_user_id = $2 FOR UPDATE`, [
          uuidParam.parse(String(req.params.id)),
          patient.id,
        ]),
      );
      const s = rows[0];
      if (!s) throw careError(404, 'This suggestion could not be found.');
      if (s.status !== 'pending') throw careError(409, 'This suggestion was already decided.');
      const link = toCareLink((await tx.query(`SELECT * FROM care_links WHERE id = $1`, [s.link_id])).rows[0]!);
      let resultId: string;
      let kind: 'medicine' | 'prescription';
      if (s.kind === 'medicine') {
        const m = medicineInput.parse(s.payload);
        const note = `Suggested by ${String(s.caregiver_name)}.`;
        const { rows: created } = await tx.query(
          `INSERT INTO medicines (id, user_id, name, strength, form, dose_amount, instructions, reason, prescribed_by,
                                  start_date, end_date, notes, source)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'manual') RETURNING id`,
          [randomUUID(), patient.id, m.name, m.strength, m.form, m.doseAmount, m.instructions, m.reason, m.prescribedBy, m.startDate, m.endDate,
            m.notes ? `${m.notes}\n${note}` : note],
        );
        resultId = String(created[0]!.id);
        kind = 'medicine';
        await logEvent(tx, link, 'suggestion_kept', `You kept the medicine ${m.name} suggested by ${String(s.caregiver_name)}.`);
      } else {
        const notes = (s.payload as { notes?: string | null })?.notes ?? null;
        const { rows: created } = await tx.query(
          `INSERT INTO prescriptions (id, user_id, image_file, image_type, doctor_name, issued_date, notes)
           VALUES ($1, $2, $3, $4, NULL, NULL, $5) RETURNING id`,
          [randomUUID(), patient.id, s.image_file, s.image_type, notes ? `${notes} (sent by ${String(s.caregiver_name)})` : `Sent by ${String(s.caregiver_name)}.`],
        );
        resultId = String(created[0]!.id);
        kind = 'prescription';
        await logEvent(tx, link, 'suggestion_kept', `You kept the prescription photo sent by ${String(s.caregiver_name)}.`);
      }
      // The photo now belongs to the prescription, so the suggestion no longer points to it.
      await tx.query(`UPDATE care_suggestions SET status = 'kept', result_id = $2, decided_at = now(), image_file = NULL WHERE id = $1`, [
        s.id,
        resultId,
      ]);
      return { kind, id: resultId };
    });
    res.json(result);
  });

  /** Patient: remove it. Nothing is added; a photo is deleted. */
  router.post('/suggestions/:id/remove', async (req, res) => {
    const patient = currentUser(req);
    const removed = await db.transaction(async (tx) => {
      const { rows } = await withSuggestionTables(() =>
        tx.query(`SELECT * FROM care_suggestions WHERE id = $1 AND patient_user_id = $2 FOR UPDATE`, [
          uuidParam.parse(String(req.params.id)),
          patient.id,
        ]),
      );
      const s = rows[0];
      if (!s) throw careError(404, 'This suggestion could not be found.');
      if (s.status !== 'pending') throw careError(409, 'This suggestion was already decided.');
      const link = toCareLink((await tx.query(`SELECT * FROM care_links WHERE id = $1`, [s.link_id])).rows[0]!);
      await tx.query(`UPDATE care_suggestions SET status = 'removed', decided_at = now(), image_file = NULL WHERE id = $1`, [s.id]);
      const what = s.kind === 'medicine' ? `the medicine ${String((s.payload as { name?: string }).name ?? '')}` : 'the prescription photo';
      await logEvent(tx, link, 'suggestion_removed', `You removed ${what} suggested by ${String(s.caregiver_name)}.`);
      return s.image_file ? String(s.image_file) : null;
    });
    if (removed) await uploads.remove(removed);
    res.status(204).end();
  });

  return router;
}

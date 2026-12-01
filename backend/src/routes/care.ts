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
import { currentUser, type AuthedUser } from '../http/auth.js';
import { ApiError } from '../http/errors.js';
import { carePermissions, codeBody, doseActionBody, inviteBody, uuidParam } from '../http/schemas.js';
import { loadProfileRow } from './profile.js';

/**
 * Caregiver access. The server, not the app, decides what a caregiver may see:
 * - Only the patient can invite, change permissions or remove access.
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
  viewMedicines: 'See my medicines',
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

async function pendingByCode(db: Queryable, caregiver: AuthedUser, rawCode: string): Promise<CareLink> {
  const code = normaliseCode(rawCode);
  const { rows } = code.length === CODE_LENGTH ? await db.query(`SELECT * FROM care_links WHERE invite_code = $1`, [code]) : { rows: [] };
  if (!rows[0]) throw careError(404, 'This code is not valid. Check it and try again.');
  const link = await expireIfNeeded(db, toCareLink(rows[0]));
  if (link.status !== 'pending') throw careError(410, 'This invitation has expired. Ask for a new one.');
  if (link.patientUserId === caregiver.id) throw careError(403, 'You cannot accept your own invitation.');
  if (link.caregiverEmail.toLowerCase() !== caregiver.email.toLowerCase()) {
    throw careError(403, 'This invitation was sent to a different email address. Sign in with that account to accept it.');
  }
  return link;
}

/** Today's planned doses of a patient, in the patient's own time zone. */
async function patientTodayDoses(db: Queryable, patientUserId: string, now: Date): Promise<ScheduledDose[]> {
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

export function careRoutes(db: Db): Router {
  const router = Router();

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
    const link = await pendingByCode(db, currentUser(req), codeBody.parse(req.body).code);
    res.json({ linkId: link.id, patientName: link.patientName, permissions: link.permissions, expiresAt: link.inviteExpiresAt });
  });

  router.post('/invites/accept', async (req, res) => {
    const caregiver = currentUser(req);
    const { code } = codeBody.parse(req.body);
    const link = await db.transaction(async (tx) => {
      const pending = await pendingByCode(tx, caregiver, code);
      const next = await update(tx, pending.id, `status = 'active', caregiver_user_id = $2, invite_code = NULL, accepted_at = now()`, [
        caregiver.id,
      ]);
      await logEvent(tx, next, 'accepted', `${next.caregiverName} accepted your invitation.`);
      return next;
    });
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

  router.post('/caring/:id/leave', async (req, res) => {
    const caregiver = currentUser(req);
    await db.transaction(async (tx) => {
      const link = await caregiverLink(tx, caregiver, String(req.params.id));
      const next = await update(tx, link.id, `status = 'left'`, []);
      await logEvent(tx, next, 'left', `${next.caregiverName} stopped being your caregiver.`);
    });
    res.status(204).end();
  });

  /** Everything the caregiver may see. Sections the patient has not shared are null and never queried. */
  router.get('/caring/:id/view', async (req, res) => {
    const link = await caregiverLink(db, currentUser(req), String(req.params.id));
    const p = link.permissions;
    const now = new Date();
    const [medicines, todayDoses, profile] = await Promise.all([
      p.viewMedicines
        ? db.query(`SELECT * FROM medicines WHERE user_id = $1 AND status = 'active' ORDER BY lower(name)`, [link.patientUserId])
        : null,
      p.viewTodayDoses ? patientTodayDoses(db, link.patientUserId, now) : null,
      p.viewHealthInfo ? loadProfileRow(db, link.patientUserId) : null,
    ]);
    res.json({
      link,
      medicines: medicines ? medicines.rows.map(toMedicine) : null,
      todayDoses,
      health: profile ? { bloodGroup: profile.blood_group, allergies: profile.allergies, notes: profile.health_notes } : null,
    });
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

  return router;
}

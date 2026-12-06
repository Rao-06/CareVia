import { randomUUID } from 'node:crypto';

import { Router } from 'express';

import { describeTimes, notifyCaregivers } from '../care-notices.js';
import type { Db } from '../db.js';
import type { Mailer } from '../email.js';
import { toDoseLogEntry, toSchedule, type Schedule } from '../domain/types.js';
import { currentUser } from '../http/auth.js';
import { badRequest, notFound } from '../http/errors.js';
import { doseRecordBody, scheduleInput, uuidParam } from '../http/schemas.js';

type ScheduleBody = ReturnType<typeof scheduleInput.parse>;

/** Whether a change affects when doses happen (and so needs a new activeFrom). Same rule as the app. */
function timingChanged(current: Schedule, input: ScheduleBody): boolean {
  return (
    current.type !== input.type ||
    JSON.stringify(current.times) !== JSON.stringify(input.times) ||
    JSON.stringify(current.frequency) !== JSON.stringify(input.frequency) ||
    current.startDate !== input.startDate
  );
}

/**
 * Schedules: GET /schedules, PUT /medicines/:id/schedule, DELETE /medicines/:id/schedule.
 * Dose records: GET /dose-log, PUT /dose-log/:doseId, DELETE /dose-log/:doseId.
 */
export function scheduleRoutes(db: Db, mailer: Mailer): Router {
  const router = Router();

  router.get('/schedules', async (req, res) => {
    const { rows } = await db.query(`SELECT * FROM schedules WHERE user_id = $1`, [currentUser(req).id]);
    res.json(rows.map(toSchedule));
  });

  router.put('/medicines/:id/schedule', async (req, res) => {
    const user = currentUser(req);
    const medicineId = uuidParam.parse(req.params.id);
    const input = scheduleInput.parse(req.body);
    const times = input.type === 'fixed' ? [...new Set(input.times)].sort() : [];

    // New times (not other edits) are worth telling the caregivers about.
    let timesChanged = true;
    let medicineName = '';
    const schedule = await db.transaction(async (tx) => {
      const med = await tx.query<{ id: string; name: string }>(`SELECT id, name FROM medicines WHERE id = $1 AND user_id = $2 FOR UPDATE`, [medicineId, user.id]);
      if (!med.rows[0]) throw notFound('Medicine not found.');
      const existing = await tx.query(`SELECT * FROM schedules WHERE medicine_id = $1`, [medicineId]);
      const current = existing.rows[0] ? toSchedule(existing.rows[0]) : null;
      medicineName = med.rows[0].name;
      const params = [JSON.stringify(times), JSON.stringify(input.frequency), input.startDate, input.endDate, input.dueWindowMinutes];
      if (current) {
        const resetFrom = timingChanged(current, { ...input, times });
        timesChanged = resetFrom;
        const { rows } = await tx.query(
          `UPDATE schedules SET type = $2, times = $3::jsonb, frequency = $4::jsonb, start_date = $5, end_date = $6,
                  due_window_minutes = $7, active_from = CASE WHEN $8 THEN now() ELSE active_from END, updated_at = now()
            WHERE id = $1 RETURNING *`,
          [current.id, input.type, ...params, resetFrom],
        );
        return toSchedule(rows[0]!);
      }
      const { rows } = await tx.query(
        `INSERT INTO schedules (id, user_id, medicine_id, type, times, frequency, start_date, end_date, due_window_minutes, active_from)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, now()) RETURNING *`,
        [randomUUID(), user.id, medicineId, input.type, ...params],
      );
      return toSchedule(rows[0]!);
    });
    res.json(schedule);
    if (timesChanged) {
      const when = input.type === 'fixed' ? describeTimes(times) : 'only when needed (no set times)';
      void notifyCaregivers(db, mailer, user.id, (first) => ({
        subject: `${first}'s ${medicineName}: ${input.type === 'fixed' ? `times set (${when})` : 'taken only when needed'}`,
        heading: `${first} set the times for ${medicineName}`,
        paragraphs: [
          `${user.fullName} now takes ${medicineName} ${input.type === 'fixed' ? `at ${when}` : when}.`,
          input.type === 'fixed'
            ? 'Carevia reminds you on your phone at these times. Open Carevia once so your phone picks up the new times.'
            : 'There are no set times, so there are no reminders for it.',
        ],
      }));
    }
  });

  router.delete('/medicines/:id/schedule', async (req, res) => {
    await db.query(`DELETE FROM schedules WHERE medicine_id = $1 AND user_id = $2`, [uuidParam.parse(req.params.id), currentUser(req).id]);
    res.status(204).end();
  });

  router.get('/dose-log', async (req, res) => {
    const { rows } = await db.query(`SELECT * FROM dose_log WHERE user_id = $1 ORDER BY scheduled_at DESC`, [currentUser(req).id]);
    res.json(rows.map(toDoseLogEntry));
  });

  /**
   * The patient records a dose. Who recorded it and when are set by the
   * server, never taken from the request. Future doses cannot be marked.
   */
  router.put('/dose-log/:doseId', async (req, res) => {
    const user = currentUser(req);
    const doseId = String(req.params.doseId);
    if (!/^[0-9a-f-]{36}@\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(doseId)) throw badRequest('Unknown dose.');
    const body = doseRecordBody.parse(req.body);
    if (new Date(body.scheduledAt).getTime() > Date.now() + 60_000) {
      throw badRequest('A dose cannot be marked before its time.');
    }
    const med = await db.query(`SELECT id FROM medicines WHERE id = $1 AND user_id = $2`, [body.medicineId, user.id]);
    if (!med.rows[0]) throw notFound('Medicine not found.');
    const { rows } = await db.query(
      `INSERT INTO dose_log (user_id, dose_id, medicine_id, schedule_id, medicine_name, strength, dose_amount, scheduled_at,
                             action, recorded_at, recorded_by_role, recorded_by_user_id, recorded_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), 'patient', $1, $10)
       ON CONFLICT (user_id, dose_id) DO UPDATE SET action = EXCLUDED.action, recorded_at = EXCLUDED.recorded_at,
              recorded_by_role = EXCLUDED.recorded_by_role, recorded_by_user_id = EXCLUDED.recorded_by_user_id,
              recorded_by_name = EXCLUDED.recorded_by_name
       RETURNING *`,
      [user.id, doseId, body.medicineId, body.scheduleId, body.medicineName, body.strength, body.doseAmount, body.scheduledAt, body.action, user.fullName],
    );
    res.json(toDoseLogEntry(rows[0]!));
  });

  router.delete('/dose-log/:doseId', async (req, res) => {
    await db.query(`DELETE FROM dose_log WHERE user_id = $1 AND dose_id = $2`, [currentUser(req).id, String(req.params.doseId)]);
    res.status(204).end();
  });

  return router;
}

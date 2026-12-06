import { randomUUID } from 'node:crypto';

import { Router } from 'express';
import { z } from 'zod';

import { notifyCaregivers } from '../care-notices.js';
import type { Db } from '../db.js';
import type { Mailer } from '../email.js';
import { toMedicine } from '../domain/types.js';
import { currentUser } from '../http/auth.js';
import { badRequest, notFound } from '../http/errors.js';
import { createMedicineBody, medicineInput, uuidParam } from '../http/schemas.js';

/**
 * The patient's own medicines. Every query is limited to the signed-in user,
 * so one patient can never read or change another's medicines.
 * GET /medicines, POST /medicines, PUT /medicines/:id, PATCH /medicines/:id/status, DELETE /medicines/:id
 */
export function medicineRoutes(db: Db, mailer: Mailer): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { rows } = await db.query(`SELECT * FROM medicines WHERE user_id = $1 ORDER BY lower(name)`, [currentUser(req).id]);
    res.json(rows.map(toMedicine));
  });

  router.post('/', async (req, res) => {
    const user = currentUser(req);
    const { input, origin } = createMedicineBody.parse(req.body);
    let prescriptionId: string | null = null;
    if (origin?.source === 'prescription' && origin.prescriptionId) {
      const { rows } = await db.query(`SELECT id FROM prescriptions WHERE id = $1 AND user_id = $2`, [origin.prescriptionId, user.id]);
      if (!rows[0]) throw badRequest('The prescription could not be found.');
      prescriptionId = origin.prescriptionId;
    }
    const { rows } = await db.query(
      `INSERT INTO medicines (id, user_id, name, strength, form, dose_amount, instructions, reason, prescribed_by,
                              start_date, end_date, notes, source, prescription_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [
        randomUUID(),
        user.id,
        input.name,
        input.strength,
        input.form,
        input.doseAmount,
        input.instructions,
        input.reason,
        input.prescribedBy,
        input.startDate,
        input.endDate,
        input.notes,
        origin?.source ?? 'manual',
        prescriptionId,
      ],
    );
    const created = toMedicine(rows[0]!);
    res.status(201).json(created);
    // The patient's caregivers (with "See my medicines") hear about it by email.
    const what = [created.name, created.strength].filter(Boolean).join(' ');
    void notifyCaregivers(db, mailer, user.id, (first) => ({
      subject: `${first} added a medicine: ${what}`,
      heading: `${first} added a new medicine`,
      paragraphs: [
        `${user.fullName} added ${what} to their medicines in Carevia.`,
        ...(created.instructions ? [`Instructions: ${created.instructions}`] : []),
        'Once its times are set, Carevia reminds you on your phone when it is due. Open Carevia to see it.',
      ],
    }));
  });

  router.put('/:id', async (req, res) => {
    const input = medicineInput.parse(req.body);
    const { rows } = await db.query(
      `UPDATE medicines SET name = $3, strength = $4, form = $5, dose_amount = $6, instructions = $7, reason = $8,
              prescribed_by = $9, start_date = $10, end_date = $11, notes = $12, updated_at = now()
        WHERE id = $1 AND user_id = $2 RETURNING *`,
      [
        uuidParam.parse(req.params.id),
        currentUser(req).id,
        input.name,
        input.strength,
        input.form,
        input.doseAmount,
        input.instructions,
        input.reason,
        input.prescribedBy,
        input.startDate,
        input.endDate,
        input.notes,
      ],
    );
    if (!rows[0]) throw notFound('Medicine not found.');
    res.json(toMedicine(rows[0]));
  });

  router.patch('/:id/status', async (req, res) => {
    const { status } = z.object({ status: z.enum(['active', 'stopped']) }).parse(req.body);
    // Resuming a stopped medicine resets active_since, so the stopped period never counts as missed doses.
    const { rows } = await db.query(
      `UPDATE medicines SET status = $3,
              active_since = CASE WHEN $3 = 'active' AND status <> 'active' THEN now() ELSE active_since END,
              updated_at = now()
        WHERE id = $1 AND user_id = $2 RETURNING *`,
      [uuidParam.parse(req.params.id), currentUser(req).id, status],
    );
    if (!rows[0]) throw notFound('Medicine not found.');
    res.json(toMedicine(rows[0]));
  });

  router.delete('/:id', async (req, res) => {
    // The schedule is deleted with it (ON DELETE CASCADE); past dose records are kept for history.
    const { rows } = await db.query(`DELETE FROM medicines WHERE id = $1 AND user_id = $2 RETURNING id`, [
      uuidParam.parse(req.params.id),
      currentUser(req).id,
    ]);
    if (!rows[0]) throw notFound('Medicine not found.');
    res.status(204).end();
  });

  return router;
}

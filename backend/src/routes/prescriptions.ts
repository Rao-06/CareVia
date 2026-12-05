import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { Router } from 'express';

import type { PrescriptionReader } from '../ai/prescription-reader.js';
import type { Db } from '../db.js';
import { iso } from '../db.js';
import { requirePlanFeature } from '../domain/plan.js';
import { currentUser } from '../http/auth.js';
import { ApiError, notFound } from '../http/errors.js';
import { createLimiter } from '../http/rate-limit.js';
import { candidateStatusBody, extractionSchema, prescriptionFields, uuidParam } from '../http/schemas.js';
import type { ImageType, Uploads } from '../uploads.js';

type Row = Record<string, unknown>;

/** Same shape as the app's Prescription. The photo is served to its owner from /prescriptions/:id/photo. */
function toPrescription(r: Row) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    imageUri: `/prescriptions/${String(r.id)}/photo`,
    doctorName: (r.doctor_name as string | null) ?? null,
    issuedDate: (r.issued_date as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    extraction: r.extraction ?? null,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

/** AI readings allowed per account per hour (each one is a paid call to the AI service). */
export const READS_PER_HOUR = 20;

/**
 * GET /prescriptions, POST /prescriptions (multipart: photo + fields),
 * GET /prescriptions/:id/photo, POST /prescriptions/:id/read (AI),
 * PUT /prescriptions/:id/extraction, PATCH /prescriptions/:id/candidates/:candidateId,
 * DELETE /prescriptions/:id
 */
export function prescriptionRoutes(db: Db, uploads: Uploads, reader: PrescriptionReader | null): Router {
  // Every AI reading costs money: at most READS_PER_HOUR per account.
  const readLimiter = createLimiter({
    windowMs: 60 * 60_000,
    max: READS_PER_HOUR,
    message: `You have read ${READS_PER_HOUR} prescriptions in the last hour. Please wait a while and try again, or add the medicines yourself.`,
  });
  const router = Router();

  async function own(req: { params: Record<string, string | undefined>; user?: unknown }, userId: string): Promise<Row> {
    const { rows } = await db.query(`SELECT * FROM prescriptions WHERE id = $1 AND user_id = $2`, [uuidParam.parse(req.params.id), userId]);
    if (!rows[0]) throw notFound('This prescription could not be found.');
    return rows[0];
  }

  router.get('/', async (req, res) => {
    const { rows } = await db.query(`SELECT * FROM prescriptions WHERE user_id = $1 ORDER BY created_at DESC`, [currentUser(req).id]);
    res.json(rows.map(toPrescription));
  });

  router.post('/', uploads.single, async (req, res) => {
    const user = currentUser(req);
    const fields = prescriptionFields.parse(req.body ?? {});
    const saved = await uploads.save(req.file);
    try {
      const { rows } = await db.query(
        `INSERT INTO prescriptions (id, user_id, image_file, image_type, doctor_name, issued_date, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [randomUUID(), user.id, saved.fileName, saved.type, fields.doctorName, fields.issuedDate, fields.notes],
      );
      res.status(201).json(toPrescription(rows[0]!));
    } catch (error) {
      await uploads.remove(saved.fileName);
      throw error;
    }
  });

  router.get('/:id/photo', async (req, res) => {
    const row = await own(req, currentUser(req).id);
    uploads.send(res, String(row.image_file), String(row.image_type));
  });

  /**
   * Reads the stored photo with the AI reader and saves the result for the
   * patient to review. Premium only, checked here on the server (403
   * premium_required), so the app cannot unlock it.
   */
  router.post('/:id/read', async (req, res) => {
    const user = currentUser(req);
    const row = await own(req, user.id);
    await requirePlanFeature(db, user.id, 'prescriptionReading');
    if (!reader) {
      throw new ApiError(
        503,
        'reader_unavailable',
        'Automatic reading is not switched on for this Carevia server. You can add the medicines yourself while looking at the photo.',
      );
    }
    // Counted only for real readings (after the ownership and plan checks).
    readLimiter.hit(user.id);
    const image = await readFile(uploads.pathOf(String(row.image_file)));
    const result = await reader.read(image, row.image_type as ImageType);
    if (result.status !== 'ok') {
      res.json(result);
      return;
    }
    await db.query(`UPDATE prescriptions SET extraction = $2::jsonb, updated_at = now() WHERE id = $1`, [
      row.id,
      JSON.stringify(result.extraction),
    ]);
    res.json(result);
  });

  router.put('/:id/extraction', async (req, res) => {
    const row = await own(req, currentUser(req).id);
    const extraction = extractionSchema.parse(req.body);
    const { rows } = await db.query(`UPDATE prescriptions SET extraction = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`, [
      row.id,
      JSON.stringify(extraction),
    ]);
    res.json(toPrescription(rows[0]!));
  });

  router.patch('/:id/candidates/:candidateId', async (req, res) => {
    const user = currentUser(req);
    const body = candidateStatusBody.parse(req.body);
    const id = uuidParam.parse(req.params.id);
    const updated = await db.transaction(async (tx) => {
      const { rows } = await tx.query(`SELECT * FROM prescriptions WHERE id = $1 AND user_id = $2 FOR UPDATE`, [id, user.id]);
      const row = rows[0];
      if (!row) throw notFound('This prescription could not be found.');
      const extraction = row.extraction as { candidates: { id: string; status: string; medicineId: string | null }[] } | null;
      const candidate = extraction?.candidates.find((c) => c.id === req.params.candidateId);
      if (!extraction || !candidate) throw notFound('This medicine could not be found on the prescription.');
      if (body.medicineId) {
        const med = await tx.query(`SELECT id FROM medicines WHERE id = $1 AND user_id = $2`, [body.medicineId, user.id]);
        if (!med.rows[0]) throw notFound('Medicine not found.');
      }
      candidate.status = body.status;
      candidate.medicineId = body.medicineId;
      const result = await tx.query(`UPDATE prescriptions SET extraction = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`, [
        id,
        JSON.stringify(extraction),
      ]);
      return result.rows[0]!;
    });
    res.json(toPrescription(updated));
  });

  router.delete('/:id', async (req, res) => {
    const row = await own(req, currentUser(req).id);
    // Medicines added from it stay; their link is cleared (ON DELETE SET NULL).
    await db.query(`DELETE FROM prescriptions WHERE id = $1`, [row.id]);
    await uploads.remove(String(row.image_file));
    res.status(204).end();
  });

  return router;
}

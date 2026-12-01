import { Router } from 'express';

import type { Db, Queryable } from '../db.js';
import { isoOrNull } from '../db.js';
import { currentUser } from '../http/auth.js';
import { conflict, notFound } from '../http/errors.js';
import { profileUpdate } from '../http/schemas.js';
import type { Uploads } from '../uploads.js';
import { isUniqueViolation } from './auth.js';

interface ProfileRow {
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  email_verified: boolean;
  date_of_birth: string | null;
  gender: string | null;
  address: string;
  avatar_file: string | null;
  avatar_type: string | null;
  blood_group: string | null;
  allergies: string;
  health_notes: string;
  updated_at: unknown;
}

export async function loadProfileRow(db: Queryable, userId: string): Promise<ProfileRow | null> {
  const { rows } = await db.query<ProfileRow>(
    `SELECT p.*, u.full_name, u.email, u.phone FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

/** Same shape as the app's PatientProfile. The photo is served from /profile/avatar to its owner only. */
function toProfile(r: ProfileRow) {
  const updatedAt = isoOrNull(r.updated_at);
  return {
    userId: r.user_id,
    fullName: r.full_name,
    email: r.email,
    emailVerified: r.email_verified,
    phone: r.phone,
    dateOfBirth: r.date_of_birth,
    gender: r.gender,
    address: r.address,
    avatarUri: r.avatar_file ? `/profile/avatar?v=${encodeURIComponent(r.avatar_file)}` : null,
    health: { bloodGroup: r.blood_group, allergies: r.allergies, notes: r.health_notes },
    updatedAt,
  };
}

/** GET/PUT /profile, PUT/DELETE/GET /profile/avatar. Only ever the signed-in patient's own profile. */
export function profileRoutes(db: Db, uploads: Uploads): Router {
  const router = Router();

  async function load(userId: string) {
    let row = await loadProfileRow(db, userId);
    if (!row) {
      await db.query(`INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
      row = await loadProfileRow(db, userId);
    }
    if (!row) throw notFound('Your profile could not be found.');
    return row;
  }

  router.get('/', async (req, res) => {
    res.json(toProfile(await load(currentUser(req).id)));
  });

  router.put('/', async (req, res) => {
    const user = currentUser(req);
    const body = profileUpdate.parse(req.body);
    const current = await load(user.id);
    const emailChanged = body.email !== current.email.toLowerCase();
    try {
      await db.transaction(async (tx) => {
        await tx.query(`UPDATE users SET full_name = $2, email = $3, phone = $4, updated_at = now() WHERE id = $1`, [
          user.id,
          body.fullName,
          body.email,
          body.phone,
        ]);
        await tx.query(
          `UPDATE profiles SET date_of_birth = $2, gender = $3, address = $4, blood_group = $5, allergies = $6,
                  health_notes = $7, email_verified = CASE WHEN $8 THEN false ELSE email_verified END, updated_at = now()
            WHERE user_id = $1`,
          [user.id, body.dateOfBirth, body.gender, body.address, body.health.bloodGroup, body.health.allergies, body.health.notes, emailChanged],
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('Another account already uses this email address.', 'email_in_use');
      throw error;
    }
    res.json(toProfile(await load(user.id)));
  });

  router.put('/avatar', uploads.single, async (req, res) => {
    const user = currentUser(req);
    const saved = await uploads.save(req.file);
    const before = await load(user.id);
    await db.query(`UPDATE profiles SET avatar_file = $2, avatar_type = $3, updated_at = now() WHERE user_id = $1`, [
      user.id,
      saved.fileName,
      saved.type,
    ]);
    await uploads.remove(before.avatar_file);
    res.json(toProfile(await load(user.id)));
  });

  router.delete('/avatar', async (req, res) => {
    const user = currentUser(req);
    const before = await load(user.id);
    await db.query(`UPDATE profiles SET avatar_file = NULL, avatar_type = NULL, updated_at = now() WHERE user_id = $1`, [user.id]);
    await uploads.remove(before.avatar_file);
    res.json(toProfile(await load(user.id)));
  });

  router.get('/avatar', async (req, res) => {
    const row = await load(currentUser(req).id);
    if (!row.avatar_file || !row.avatar_type) throw notFound('No profile photo.');
    uploads.send(res, row.avatar_file, row.avatar_type);
  });

  return router;
}

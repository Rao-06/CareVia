import { randomUUID } from 'node:crypto';

import { Router, type Request } from 'express';
import { z } from 'zod';

import type { Db, Queryable } from '../db.js';
import { iso, isoOrNull } from '../db.js';
import { ApiError, conflict, notFound } from '../http/errors.js';
import { email, isoDate, uuidParam } from '../http/schemas.js';
import { isUniqueViolation } from '../routes/auth.js';
import { recordAudit } from './audit.js';
import { loadConnections } from './care-connections.js';
import { cancelSubscription } from './subscriptions-routes.js';
import { planColumns, planCondition, type PlanName, type SubscriptionStatus } from './plans.js';
import { inRange, timeZoneParam } from './query.js';
import { currentAdmin, requireRole } from './session.js';

/**
 * User management for administrators.
 *
 *   GET    /admin/users                 list: search, filters, sorting, pages
 *   GET    /admin/users/:id             one account
 *   GET    /admin/users/:id/caregivers  caregiver connections, both ways (no medical data)
 *   PATCH  /admin/users/:id             edit name, email, phone
 *   POST   /admin/users/:id/deactivate  stop the account being used (reversible)
 *   POST   /admin/users/:id/reactivate
 *   DELETE /admin/users/:id             soft delete (super administrators only)
 *
 * PRIVACY: only account fields (name, email, phone, dates, status) and
 * sign-in times. Never the profile's health fields, medicines,
 * prescriptions, schedules or dose records. There is no "create user": a
 * patient account has a password only its owner should know, and Carevia has
 * no email service to send an invitation.
 */

type AccountStatus = 'active' | 'deactivated' | 'deleted';

const SORT_COLUMNS = {
  name: 'lower(u.full_name)',
  email: 'lower(u.email)',
  registeredAt: 'u.created_at',
  lastLoginAt: 'ls.last_login_at',
  status: 'u.status',
} as const;

const listQuery = z
  .object({
    search: z.string().trim().max(120).optional(),
    plan: z.enum(['basic', 'premium']).optional(),
    status: z.enum(['active', 'deactivated', 'deleted']).optional(),
    registeredFrom: isoDate.optional(),
    registeredTo: isoDate.optional(),
    tz: timeZoneParam,
    sort: z.enum(Object.keys(SORT_COLUMNS) as [keyof typeof SORT_COLUMNS]).default('registeredAt'),
    dir: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((n) => [10, 20, 50, 100].includes(n), 'Page size must be 10, 20, 50 or 100')
      .default(20),
  })
  .refine((q) => !q.registeredFrom || !q.registeredTo || q.registeredFrom <= q.registeredTo, {
    message: 'The start date must be on or before the end date',
    path: ['registeredFrom'],
  });

const updateBody = z.object({
  fullName: z.string().trim().min(2).max(80),
  email,
  phone: z.string().trim().max(20),
});

const deleteBody = z.object({ confirmEmail: z.string().trim().toLowerCase().max(254) });

interface UserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  created_at: unknown;
  status: AccountStatus;
  status_changed_at: unknown;
  deleted_at: unknown;
  last_login_at: unknown;
  plan: PlanName;
  subscription_status: SubscriptionStatus;
}

const toListItem = (r: UserRow) => ({
  id: r.id,
  fullName: r.full_name,
  email: r.email,
  registeredAt: iso(r.created_at),
  status: r.status,
  plan: r.plan,
  subscriptionStatus: r.subscription_status,
  lastLoginAt: isoOrNull(r.last_login_at),
});

const toDetail = (r: UserRow) => ({
  ...toListItem(r),
  phone: r.phone,
  statusChangedAt: isoOrNull(r.status_changed_at),
  deletedAt: isoOrNull(r.deleted_at),
});

/** `%` and `_` typed in a search are literal characters, not wildcards. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const SELECT_USER = `
  SELECT u.id, u.full_name, u.email, u.phone, u.created_at, u.status, u.status_changed_at, u.deleted_at,
         ls.last_login_at, ${planColumns('u')}
    FROM users u
    LEFT JOIN LATERAL (SELECT max(s.created_at) AS last_login_at FROM sessions s WHERE s.user_id = u.id) ls ON TRUE`;

async function loadUser(db: Queryable, rawId: string): Promise<UserRow> {
  const id = uuidParam.safeParse(rawId);
  if (!id.success) throw notFound('This user could not be found.');
  const { rows } = await db.query<UserRow>(`${SELECT_USER} WHERE u.id = $1`, [id.data]);
  if (!rows[0]) throw notFound('This user could not be found.');
  return rows[0];
}

const target = (u: Pick<UserRow, 'id' | 'email'>) => ({ type: 'user', id: u.id, label: u.email });

export function adminUsersRoutes(db: Db): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query);
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };

    // Deleted accounts only appear when asked for.
    where.push(q.status ? `u.status = ${add(q.status)}` : `u.status <> 'deleted'`);
    if (q.plan) where.push(planCondition(q.plan, 'u'));
    if (q.search) {
      const p = add(likePattern(q.search));
      where.push(`(u.full_name ILIKE ${p} ESCAPE '\\' OR u.email ILIKE ${p} ESCAPE '\\')`);
    }
    if (q.registeredFrom || q.registeredTo) {
      const tz = add(q.tz);
      const from = add(q.registeredFrom ?? '0001-01-01');
      const to = add(q.registeredTo ?? '9999-12-31');
      where.push(inRange('u.created_at', Number(from.slice(1)), Number(to.slice(1)), Number(tz.slice(1))));
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;

    const countParams = [...params];
    const limit = add(q.pageSize);
    const offset = add((q.page - 1) * q.pageSize);
    const order = `${SORT_COLUMNS[q.sort]} ${q.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, u.id`;

    const [rows, count] = await Promise.all([
      db.query<UserRow>(`${SELECT_USER} ${whereSql} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, params),
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM users u ${whereSql}`, countParams),
    ]);

    res.json({ items: rows.rows.map(toListItem), total: count.rows[0]!.n, page: q.page, pageSize: q.pageSize });
  });

  router.get('/:id', async (req, res) => {
    res.json(toDetail(await loadUser(db, String(req.params.id))));
  });

  router.get('/:id/caregivers', async (req, res) => {
    const user = await loadUser(db, String(req.params.id));
    res.json(await loadConnections(db, user));
  });

  router.patch('/:id', async (req, res) => {
    const admin = currentAdmin(req);
    const body = updateBody.parse(req.body);
    const before = await loadUser(db, String(req.params.id));
    if (before.status === 'deleted') throw conflict('This account has been deleted and can no longer be changed.', 'user_deleted');

    const changed = [
      before.full_name !== body.fullName && 'fullName',
      before.email.toLowerCase() !== body.email && 'email',
      before.phone !== body.phone && 'phone',
    ].filter((f): f is string => Boolean(f));

    if (changed.length) {
      try {
        await db.transaction(async (tx) => {
          await tx.query(`UPDATE users SET full_name = $2, email = $3, phone = $4, updated_at = now() WHERE id = $1`, [
            before.id,
            body.fullName,
            body.email,
            body.phone,
          ]);
          // A new email address hasn't been confirmed by its owner.
          if (changed.includes('email')) await tx.query(`UPDATE profiles SET email_verified = false WHERE user_id = $1`, [before.id]);
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          await recordAudit(db, req, { admin, action: 'user.update', target: target(before), result: 'failure', details: { reason: 'email_in_use' } });
          throw conflict('Another account already uses this email address.', 'email_in_use');
        }
        throw error;
      }
      // Which fields changed, not their values: the audit log stays free of personal details.
      await recordAudit(db, req, { admin, action: 'user.update', target: target(before), result: 'success', details: { fields: changed.join(',') } });
    }
    res.json(toDetail(await loadUser(db, before.id)));
  });

  router.post('/:id/deactivate', async (req, res) => {
    const admin = currentAdmin(req);
    const user = await loadUser(db, String(req.params.id));
    if (user.status !== 'active') throw conflict(user.status === 'deleted' ? 'This account has been deleted.' : 'This account is already deactivated.', 'invalid_status');
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE users SET status = 'deactivated', status_changed_at = now(), updated_at = now() WHERE id = $1`, [user.id]);
      // Signed out on every phone straight away.
      await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
      await recordAudit(tx, req, { admin, action: 'user.deactivate', target: target(user), result: 'success' });
    });
    res.json(toDetail(await loadUser(db, user.id)));
  });

  router.post('/:id/reactivate', async (req, res) => {
    const admin = currentAdmin(req);
    const user = await loadUser(db, String(req.params.id));
    if (user.status !== 'deactivated') throw conflict(user.status === 'deleted' ? 'A deleted account cannot be reactivated here.' : 'This account is already active.', 'invalid_status');
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE users SET status = 'active', status_changed_at = now(), updated_at = now() WHERE id = $1`, [user.id]);
      await recordAudit(tx, req, { admin, action: 'user.reactivate', target: target(user), result: 'success' });
    });
    res.json(toDetail(await loadUser(db, user.id)));
  });

  /**
   * Soft delete. The account stops working everywhere, its caregiver
   * connections end (the other person's history records why), and the rows
   * are kept for the retention policy and the audit trail. Only this
   * account's own links are touched: no other user's data changes.
   */
  router.delete('/:id', requireRole('super_admin'), async (req: Request, res) => {
    const admin = currentAdmin(req);
    const { confirmEmail } = deleteBody.parse(req.body ?? {});
    const user = await loadUser(db, String(req.params.id));
    if (user.status === 'deleted') throw conflict('This account has already been deleted.', 'invalid_status');
    if (confirmEmail !== user.email.toLowerCase()) {
      throw new ApiError(400, 'confirmation_mismatch', 'The email you typed does not match this account. Nothing was deleted.');
    }

    const ended = await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE users SET status = 'deleted', deleted_at = now(), status_changed_at = now(), updated_at = now() WHERE id = $1`,
        [user.id],
      );
      await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);

      const note = 'This connection ended because the account was closed by the Carevia team.';
      const asPatient = await tx.query<{ id: string; patient_user_id: string; status: string }>(
        `UPDATE care_links
            SET status = CASE status WHEN 'pending' THEN 'cancelled' ELSE 'revoked' END,
                invite_code = NULL, updated_at = now()
          WHERE patient_user_id = $1 AND status IN ('pending', 'active')
          RETURNING id, patient_user_id, status`,
        [user.id],
      );
      const asCaregiver = await tx.query<{ id: string; patient_user_id: string; status: string }>(
        `UPDATE care_links SET status = 'left', updated_at = now()
          WHERE caregiver_user_id = $1 AND status = 'active'
          RETURNING id, patient_user_id, status`,
        [user.id],
      );
      for (const link of [...asPatient.rows, ...asCaregiver.rows]) {
        await tx.query(`INSERT INTO care_events (id, link_id, patient_user_id, type, description) VALUES ($1, $2, $3, $4, $5)`, [
          randomUUID(),
          link.id,
          link.patient_user_id,
          link.status,
          note,
        ]);
      }
      // Premium ends with the account. Payments already recorded are kept.
      const premium = await tx.query<{ current_period_end: unknown }>(
        `SELECT current_period_end FROM subscriptions WHERE user_id = $1 AND status = 'active' AND current_period_end > now() FOR UPDATE`,
        [user.id],
      );
      if (premium.rows[0]) {
        await cancelSubscription(tx, req, admin, user, premium.rows[0].current_period_end, 'The account was deleted.');
      }

      const total = asPatient.rows.length + asCaregiver.rows.length;
      await recordAudit(tx, req, { admin, action: 'user.delete', target: target(user), result: 'success', details: { caregiverConnectionsEnded: total } });
      return total;
    });

    res.json({ ...toDetail(await loadUser(db, user.id)), caregiverConnectionsEnded: ended });
  });

  return router;
}

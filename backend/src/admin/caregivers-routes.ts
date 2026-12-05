import { Router } from 'express';
import { z } from 'zod';

import type { Db, Queryable } from '../db.js';
import { iso } from '../db.js';
import { countByBucket, inRange, previousRange, rangeQuery, type RangeQuery } from './query.js';

/**
 * Caregiver overview (Module 11).
 *
 *   GET /admin/caregivers/overview?from&to&tz[&granularity]  totals and trends
 *   GET /admin/caregivers?search&connection&sort&dir&page&pageSize  caregiver accounts
 *
 * A caregiver account is a user who has accepted at least one invitation.
 * PRIVACY: counts, names, emails and dates only. Never what a caregiver can
 * see (permissions), never dose activity, never anything medical.
 */

/** Effective status of a care_links row aliased `l` (lapsed invitations count as expired). */
const LINK_STATUS = `CASE WHEN l.status = 'pending' AND l.invite_expires_at <= now() THEN 'expired' ELSE l.status END`;

/** Columns of the grouped caregiver rows, aliased `g`. */
const SORTS = {
  name: 'lower(g.full_name)',
  patients: 'g.active_patients',
  firstConnected: 'g.first_connected',
  lastConnected: 'g.last_connected',
} as const;

const listQuery = z.object({
  search: z.string().trim().max(120).optional(),
  /** active: looks after someone now; ended: had connections, none now. */
  connection: z.enum(['active', 'ended']).optional(),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS]).default('patients'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((n) => [10, 20, 50, 100].includes(n), 'Page size must be 10, 20, 50 or 100')
    .default(20),
});

const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Caregiver totals and trends for a range (also used by the caregiver report). */
export async function caregiverOverview(db: Queryable, range: RangeQuery) {
  const prev = previousRange(range);
  const p = [range.from, range.to, range.tz, prev.from, prev.to];

  const [totals, statuses, newCaregivers, newConnections, invitations, ended] = await Promise.all([
    db.query<Record<string, number | string | null>>(
      `SELECT
         (SELECT count(DISTINCT l.caregiver_user_id)::int FROM care_links l JOIN users u ON u.id = l.caregiver_user_id
           WHERE l.accepted_at IS NOT NULL AND u.status <> 'deleted')                                 AS caregivers,
         (SELECT count(DISTINCT l.caregiver_user_id)::int FROM care_links l JOIN users u ON u.id = l.caregiver_user_id
           WHERE l.status = 'active' AND u.status <> 'deleted')                                       AS active_caregivers,
         (SELECT count(DISTINCT l.patient_user_id)::int FROM care_links l JOIN users u ON u.id = l.patient_user_id
           WHERE l.status = 'active' AND u.status <> 'deleted')                                       AS patients_with_caregivers,
         (SELECT count(*)::int FROM care_links WHERE status = 'active')                               AS active_connections,
         (SELECT count(*)::int FROM (SELECT min(accepted_at) AS at FROM care_links WHERE accepted_at IS NOT NULL GROUP BY caregiver_user_id) f
           WHERE ${inRange('f.at', 1, 2, 3)})                                                          AS new_caregivers,
         (SELECT count(*)::int FROM (SELECT min(accepted_at) AS at FROM care_links WHERE accepted_at IS NOT NULL GROUP BY caregiver_user_id) f
           WHERE ${inRange('f.at', 4, 5, 3)})                                                          AS new_caregivers_previous,
         (SELECT count(*)::int FROM care_links WHERE accepted_at IS NOT NULL AND ${inRange('accepted_at', 1, 2, 3)}) AS new_connections,
         (SELECT count(*)::int FROM care_links WHERE accepted_at IS NOT NULL AND ${inRange('accepted_at', 4, 5, 3)}) AS new_connections_previous,
         (SELECT count(*)::int FROM care_links WHERE ${inRange('created_at', 1, 2, 3)})               AS invitations,
         (SELECT count(*)::int FROM care_events WHERE type IN ('revoked', 'left') AND ${inRange('at', 1, 2, 3)}) AS ended_connections`,
      p,
    ),
    db.query<{ status: string; n: number }>(`SELECT ${LINK_STATUS} AS status, count(*)::int AS n FROM care_links l GROUP BY 1`),
    countByBucket(db, range, `SELECT min(accepted_at) AS at FROM care_links WHERE accepted_at IS NOT NULL GROUP BY caregiver_user_id`),
    countByBucket(db, range, `SELECT accepted_at AS at FROM care_links WHERE accepted_at IS NOT NULL`),
    countByBucket(db, range, `SELECT created_at AS at FROM care_links`),
    countByBucket(db, range, `SELECT at FROM care_events WHERE type IN ('revoked', 'left')`),
  ]);

  const t = totals.rows[0]!;
  const by = Object.fromEntries(statuses.rows.map((r) => [r.status, r.n]));
  const activeCaregivers = Number(t.active_caregivers);
  return {
    range,
    caregivers: Number(t.caregivers),
    activeCaregivers,
    patientsWithCaregivers: Number(t.patients_with_caregivers),
    activeConnections: Number(t.active_connections),
    /** Active connections per caregiver who has any. */
    averagePatientsPerCaregiver: activeCaregivers ? Number(t.active_connections) / activeCaregivers : null,
    newCaregivers: Number(t.new_caregivers),
    previousNewCaregivers: Number(t.new_caregivers_previous),
    newConnections: Number(t.new_connections),
    previousNewConnections: Number(t.new_connections_previous),
    invitationsSent: Number(t.invitations),
    endedConnections: Number(t.ended_connections),
    connectionStatus: {
      active: by.active ?? 0,
      pending: by.pending ?? 0,
      declined: by.declined ?? 0,
      expired: by.expired ?? 0,
      cancelled: by.cancelled ?? 0,
      revoked: by.revoked ?? 0,
      left: by.left ?? 0,
    },
    series: { newCaregivers, newConnections, invitations, endedConnections: ended },
  };
}

export function adminCaregiversRoutes(db: Db): Router {
  const router = Router();

  router.get('/overview', async (req, res) => {
    res.json(await caregiverOverview(db, rangeQuery.parse(req.query)));
  });

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query);
    const params: unknown[] = [];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where = [`l.accepted_at IS NOT NULL`, `u.status <> 'deleted'`];
    if (q.search) {
      const s = add(likePattern(q.search));
      where.push(`(u.full_name ILIKE ${s} ESCAPE '\\' OR u.email ILIKE ${s} ESCAPE '\\')`);
    }
    const having = q.connection === 'active' ? `HAVING count(*) FILTER (WHERE l.status = 'active') > 0` : q.connection === 'ended' ? `HAVING count(*) FILTER (WHERE l.status = 'active') = 0` : '';
    const grouped = `
      SELECT u.id, u.full_name, u.email, u.status,
             count(*) FILTER (WHERE l.status = 'active')::int AS active_patients,
             count(DISTINCT l.patient_user_id)::int           AS patients_ever,
             min(l.accepted_at)                               AS first_connected,
             max(l.accepted_at)                               AS last_connected
        FROM care_links l JOIN users u ON u.id = l.caregiver_user_id
       WHERE ${where.join(' AND ')}
       GROUP BY u.id ${having}`;
    const countParams = [...params];
    const limit = add(q.pageSize);
    const offset = add((q.page - 1) * q.pageSize);
    const order = `${SORTS[q.sort]} ${q.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, g.id`;

    const [rows, total] = await Promise.all([
      db.query<{
        id: string;
        full_name: string;
        email: string;
        status: string;
        active_patients: number;
        patients_ever: number;
        first_connected: unknown;
        last_connected: unknown;
      }>(`SELECT g.* FROM (${grouped}) g ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, params),
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM (${grouped}) g`, countParams),
    ]);

    res.json({
      items: rows.rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        status: r.status,
        activePatients: r.active_patients,
        patientsEver: r.patients_ever,
        firstConnectedAt: iso(r.first_connected),
        lastConnectedAt: iso(r.last_connected),
      })),
      total: total.rows[0]!.n,
      page: q.page,
      pageSize: q.pageSize,
    });
  });

  return router;
}

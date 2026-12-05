import { Router } from 'express';
import { z } from 'zod';

import type { Db } from '../db.js';
import { iso } from '../db.js';
import { notFound } from '../http/errors.js';
import { isoDate } from '../http/schemas.js';
import { inRange, timeZoneParam } from './query.js';
import { requireRole } from './session.js';

/**
 * The admin audit log, read-only (db/02-admin.sql keeps it append-only: the
 * database refuses changes and deletions).
 *
 *   GET /admin/audit-log       entries for a date range, with filters and a summary
 *   GET /admin/audit-log/:id   one entry
 *
 * Super administrators only: the log shows every administrator's actions and
 * sign-in addresses. Reading it is not itself written to the log. Entries
 * never contain medical information, passwords or tokens (see audit.ts).
 */

/** Groups of actions, by the start of their name, for the filter. */
export const AUDIT_CATEGORIES = {
  account: ['admin.'],
  users: ['user.'],
  billing: ['subscription.', 'payment.', 'payment_request.'],
  plans: ['plan.'],
  reports: ['report.'],
} as const;
type Category = keyof typeof AUDIT_CATEGORIES;

const listQuery = z
  .object({
    from: isoDate,
    to: isoDate,
    tz: timeZoneParam,
    search: z.string().trim().max(120).optional(),
    category: z.enum(Object.keys(AUDIT_CATEGORIES) as [Category]).optional(),
    result: z.enum(['success', 'failure', 'denied', 'problem']).optional(),
    admin: z.string().trim().max(254).optional(),
    dir: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((n) => [10, 20, 50, 100].includes(n), 'Page size must be 10, 20, 50 or 100')
      .default(20),
  })
  .refine((q) => q.from <= q.to, { message: 'The start date must be on or before the end date', path: ['from'] });

const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

type Row = {
  id: string;
  at: unknown;
  admin_id: string | null;
  admin_email: string | null;
  admin_name: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  result: 'success' | 'failure' | 'denied';
  details: Record<string, unknown> | null;
  ip: string | null;
};

const SELECT = `SELECT l.id::text, l.at, l.admin_id, l.admin_email, a.full_name AS admin_name, l.action, l.target_type,
                       l.target_id, l.target_label, l.result, l.details, l.ip
                  FROM admin_audit_log l LEFT JOIN admin_users a ON a.id = l.admin_id`;

const toEntry = (r: Row) => ({
  id: r.id,
  at: iso(r.at),
  admin: r.admin_id || r.admin_email ? { id: r.admin_id, email: r.admin_email, fullName: r.admin_name } : null,
  action: r.action,
  target: r.target_type ? { type: r.target_type, id: r.target_id, label: r.target_label } : null,
  result: r.result,
  details: r.details ?? {},
  ip: r.ip,
});

export function adminAuditRoutes(db: Db): Router {
  const router = Router();
  router.use(requireRole('super_admin'));

  router.get('/', async (req, res) => {
    const q = listQuery.parse(req.query);
    const params: unknown[] = [q.from, q.to, q.tz];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const rangeSql = inRange('l.at', 1, 2, 3);
    const where = [rangeSql];
    if (q.category) {
      const prefixes = AUDIT_CATEGORIES[q.category].map((p) => `l.action LIKE ${add(`${p}%`)}`);
      where.push(`(${prefixes.join(' OR ')})`);
    }
    if (q.result === 'problem') where.push(`l.result <> 'success'`);
    else if (q.result) where.push(`l.result = ${add(q.result)}`);
    if (q.admin) where.push(`lower(l.admin_email) = lower(${add(q.admin)})`);
    if (q.search) {
      const s = add(likePattern(q.search));
      where.push(
        `(l.admin_email ILIKE ${s} ESCAPE '\\' OR a.full_name ILIKE ${s} ESCAPE '\\' OR l.action ILIKE ${s} ESCAPE '\\'
          OR l.target_label ILIKE ${s} ESCAPE '\\' OR l.ip ILIKE ${s} ESCAPE '\\')`,
      );
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const countParams = [...params];
    const limit = add(q.pageSize);
    const offset = add((q.page - 1) * q.pageSize);

    const [rows, total, summary, admins] = await Promise.all([
      db.query<Row>(`${SELECT} ${whereSql} ORDER BY l.at ${q.dir === 'asc' ? 'ASC' : 'DESC'}, l.id DESC LIMIT ${limit} OFFSET ${offset}`, params),
      db.query<{ n: number }>(`SELECT count(*)::int AS n FROM admin_audit_log l LEFT JOIN admin_users a ON a.id = l.admin_id ${whereSql}`, countParams),
      // The whole range, whatever the other filters: the cards at the top.
      db.query<{ total: number; problems: number; sign_ins: number; failed_sign_ins: number; admins: number }>(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE result <> 'success')::int AS problems,
                count(*) FILTER (WHERE action = 'admin.login' AND result = 'success')::int AS sign_ins,
                count(*) FILTER (WHERE action = 'admin.login' AND result <> 'success')::int AS failed_sign_ins,
                count(DISTINCT admin_id) FILTER (WHERE result = 'success')::int AS admins
           FROM admin_audit_log l WHERE ${rangeSql}`,
        [q.from, q.to, q.tz],
      ),
      // Everyone who appears in the log, for the "Administrator" filter.
      db.query<{ email: string; full_name: string | null }>(
        `SELECT DISTINCT ON (lower(l.admin_email)) l.admin_email AS email, a.full_name
           FROM admin_audit_log l LEFT JOIN admin_users a ON a.id = l.admin_id
          WHERE l.admin_email IS NOT NULL AND l.admin_id IS NOT NULL
          ORDER BY lower(l.admin_email)`,
      ),
    ]);

    const s = summary.rows[0]!;
    res.json({
      items: rows.rows.map(toEntry),
      total: total.rows[0]!.n,
      page: q.page,
      pageSize: q.pageSize,
      summary: { total: s.total, problems: s.problems, signIns: s.sign_ins, failedSignIns: s.failed_sign_ins, admins: s.admins },
      admins: admins.rows.map((a) => ({ email: a.email, fullName: a.full_name })),
    });
  });

  router.get('/:id', async (req, res) => {
    const id = z.string().regex(/^\d{1,18}$/).safeParse(req.params.id);
    const { rows } = id.success ? await db.query<Row>(`${SELECT} WHERE l.id = $1`, [id.data]) : { rows: [] };
    if (!rows[0]) throw notFound('This audit entry could not be found.');
    res.json(toEntry(rows[0]));
  });

  return router;
}

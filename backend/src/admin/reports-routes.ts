import { Router, type Request } from 'express';
import { z } from 'zod';

import type { Db, Queryable } from '../db.js';
import { notFound } from '../http/errors.js';
import { recordAudit } from './audit.js';
import { caregiverOverview } from './caregivers-routes.js';
import { planCondition, premiumNowSql, subscriptionStatusSql } from './plans.js';
import { countByBucket, inRange, rangeQuery, sumByBucket, type BucketPoint, type RangeQuery } from './query.js';
import { salesSummary } from './sales-routes.js';
import { currentAdmin } from './session.js';
import { premiumCurrency } from './subscriptions-routes.js';

/**
 * Reports (Module 12).
 *
 *   GET /admin/reports/:kind?from&to&tz[&granularity]          the report
 *   GET /admin/reports/:kind/export?from&to&tz[&granularity]   the same, as CSV (audited)
 *
 * kind: users | subscriptions | sales | caregivers | platform
 *
 * Every report has the same shape: summary figures, a table of figures per
 * period (day/week/month/year), and optional breakdown tables. PRIVACY:
 * counts and sums across accounts only. No report lists individual users,
 * and none touches medicines, prescriptions, schedules or dose records.
 * Money comes only from verified payments.
 */

export const REPORT_KINDS = ['users', 'subscriptions', 'sales', 'caregivers', 'platform'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

type Format = 'count' | 'money' | 'decimal';
interface Column {
  key: string;
  label: string;
  format: Format;
}
interface SummaryItem {
  key: string;
  label: string;
  value: number | null;
  format: Format;
  note?: string;
}
interface Report {
  kind: ReportKind;
  title: string;
  description: string;
  range: RangeQuery;
  currency: string;
  summary: SummaryItem[];
  series: { columns: Column[]; rows: ({ bucket: string } & Record<string, number>)[] };
  tables: { title: string; columns: (Column | { key: string; label: string; format: 'text' })[]; rows: Record<string, string | number>[] }[];
}

const count = (key: string, label: string, value: number | null, note?: string): SummaryItem => ({ key, label, value, format: 'count', ...(note ? { note } : {}) });
const money = (key: string, label: string, value: number | null, note?: string): SummaryItem => ({ key, label, value, format: 'money', ...(note ? { note } : {}) });

/** Puts several bucket series side by side: one row per period. */
function merge(series: Record<string, { bucket: string; value: number }[]>): ({ bucket: string } & Record<string, number>)[] {
  const keys = Object.keys(series);
  const first = series[keys[0]!] ?? [];
  return first.map((p, i) => {
    const row: { bucket: string } & Record<string, number> = { bucket: p.bucket } as { bucket: string } & Record<string, number>;
    for (const k of keys) row[k] = series[k]![i]?.value ?? 0;
    return row;
  });
}
/** Minor units as a decimal amount. Every currency a plan can use has 2 decimals. */
const moneyText = (minor: number | null) => (minor === null ? null : (minor / 100).toFixed(2));
const counts = (points: BucketPoint[]) => points.map((p) => ({ bucket: p.bucket, value: p.count }));

const audited = (action: string) => `SELECT at FROM admin_audit_log WHERE action = '${action}' AND result = 'success'`;

async function auditCount(db: Queryable, range: RangeQuery, action: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM admin_audit_log WHERE action = $4 AND result = 'success' AND ${inRange('at', 1, 2, 3)}`,
    [range.from, range.to, range.tz, action],
  );
  return rows[0]!.n;
}

async function usersReport(db: Queryable, range: RangeQuery, currency: string): Promise<Report> {
  const [now, period, deactivations, reactivations, deletions, registrations, signIns, deactSeries, delSeries] = await Promise.all([
    db.query<Record<string, number>>(
      `SELECT count(*) FILTER (WHERE status <> 'deleted')::int AS total,
              count(*) FILTER (WHERE status = 'active')::int AS active,
              count(*) FILTER (WHERE status = 'deactivated')::int AS deactivated,
              count(*) FILTER (WHERE status = 'deleted')::int AS deleted,
              count(*) FILTER (WHERE status <> 'deleted' AND ${planCondition('premium', 'u')})::int AS premium,
              count(*) FILTER (WHERE status <> 'deleted' AND ${planCondition('basic', 'u')})::int AS basic
         FROM users u`,
    ),
    db.query<{ registered: number; signed_in: number }>(
      `SELECT (SELECT count(*)::int FROM users WHERE ${inRange('created_at', 1, 2, 3)}) AS registered,
              (SELECT count(DISTINCT user_id)::int FROM sessions WHERE ${inRange('created_at', 1, 2, 3)}) AS signed_in`,
      [range.from, range.to, range.tz],
    ),
    auditCount(db, range, 'user.deactivate'),
    auditCount(db, range, 'user.reactivate'),
    auditCount(db, range, 'user.delete'),
    countByBucket(db, range, `SELECT created_at AS at FROM users`),
    countByBucket(db, range, `SELECT created_at AS at FROM sessions`),
    countByBucket(db, range, audited('user.deactivate')),
    countByBucket(db, range, audited('user.delete')),
  ]);
  const n = now.rows[0]!;
  const p = period.rows[0]!;
  return {
    kind: 'users',
    title: 'User report',
    description: 'Registrations, sign-ins, plans and account status.',
    range,
    currency,
    summary: [
      count('total', 'Registered accounts', n.total!, 'Today, excluding deleted'),
      count('registered', 'New registrations', p.registered),
      count('signedIn', 'Users who signed in', p.signed_in),
      count('basic', 'On Basic', n.basic!, 'Today'),
      count('premium', 'On Premium', n.premium!, 'Today'),
      count('deactivations', 'Deactivated by an admin', deactivations),
      count('reactivations', 'Reactivated by an admin', reactivations),
      count('deletions', 'Deleted by an admin', deletions),
    ],
    series: {
      columns: [
        { key: 'registrations', label: 'New registrations', format: 'count' },
        { key: 'signIns', label: 'Sign-ins', format: 'count' },
        { key: 'deactivations', label: 'Deactivations', format: 'count' },
        { key: 'deletions', label: 'Deletions', format: 'count' },
      ],
      rows: merge({ registrations: counts(registrations), signIns: counts(signIns), deactivations: counts(deactSeries), deletions: counts(delSeries) }),
    },
    tables: [
      {
        title: 'Accounts by status today',
        columns: [
          { key: 'status', label: 'Status', format: 'text' },
          { key: 'accounts', label: 'Accounts', format: 'count' },
        ],
        rows: [
          { status: 'Active', accounts: n.active! },
          { status: 'Deactivated', accounts: n.deactivated! },
          { status: 'Deleted', accounts: n.deleted! },
        ],
      },
    ],
  };
}

async function subscriptionsReport(db: Queryable, range: RangeQuery, currency: string): Promise<Report> {
  const p = [range.from, range.to, range.tz];
  const [now, period, lengths, started, renewed, cancelled] = await Promise.all([
    db.query<Record<string, number>>(
      `SELECT count(*) FILTER (WHERE st = 'active')::int AS active,
              count(*) FILTER (WHERE st = 'expired')::int AS expired,
              count(*) FILTER (WHERE st = 'cancelled')::int AS cancelled,
              count(*) FILTER (WHERE st = 'active' AND s.current_period_end <= now() + interval '7 days')::int AS expiring
         FROM (SELECT s.*, ${subscriptionStatusSql('s')} AS st FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted') s`,
    ),
    db.query<Record<string, number>>(
      `SELECT count(*) FILTER (WHERE action = 'activated')::int AS started,
              count(*) FILTER (WHERE action = 'extended')::int AS renewed,
              count(*) FILTER (WHERE action = 'cancelled')::int AS cancelled,
              count(*) FILTER (WHERE action <> 'cancelled' AND complimentary)::int AS complimentary,
              coalesce(sum(days) FILTER (WHERE action <> 'cancelled'), 0)::int AS days
         FROM subscription_history WHERE ${inRange('at', 1, 2, 3)}`,
      p,
    ),
    db.query<{ days: number; n: number; paid: number }>(
      `SELECT days, count(*)::int AS n, count(*) FILTER (WHERE NOT complimentary)::int AS paid
         FROM subscription_history WHERE action <> 'cancelled' AND ${inRange('at', 1, 2, 3)}
        GROUP BY days ORDER BY days`,
      p,
    ),
    countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'activated'`),
    countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'extended'`),
    countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'cancelled'`),
  ]);
  const n = now.rows[0]!;
  const q = period.rows[0]!;
  return {
    kind: 'subscriptions',
    title: 'Subscription report',
    description: 'Premium started, renewed, cancelled and running.',
    range,
    currency,
    summary: [
      count('active', 'Active Premium', n.active!, 'Today'),
      count('expiring', 'Ending within 7 days', n.expiring!, 'Today'),
      count('expired', 'Expired', n.expired!, 'Today'),
      count('cancelledNow', 'Cancelled', n.cancelled!, 'Today'),
      count('started', 'Premium started', q.started!),
      count('renewed', 'Renewals', q.renewed!),
      count('complimentary', 'Complimentary grants', q.complimentary!),
      count('cancelled', 'Cancellations', q.cancelled!),
      count('days', 'Premium days given', q.days!),
    ],
    series: {
      columns: [
        { key: 'started', label: 'Premium started', format: 'count' },
        { key: 'renewed', label: 'Renewals', format: 'count' },
        { key: 'cancelled', label: 'Cancellations', format: 'count' },
      ],
      rows: merge({ started: counts(started), renewed: counts(renewed), cancelled: counts(cancelled) }),
    },
    tables: [
      {
        title: 'Lengths given in this period',
        columns: [
          { key: 'length', label: 'Days added', format: 'text' },
          { key: 'grants', label: 'Times', format: 'count' },
          { key: 'paid', label: 'With a payment', format: 'count' },
        ],
        rows: lengths.rows.map((r) => ({ length: `${r.days} days`, grants: r.n, paid: r.paid })),
      },
    ],
  };
}

async function salesReport(db: Queryable, range: RangeQuery, currency: string): Promise<Report> {
  const [summary, revenue, voided, methods] = await Promise.all([
    salesSummary(db, range),
    sumByBucket(db, range, `SELECT (paid_on::timestamp AT TIME ZONE $4) AS at, amount_minor AS value FROM subscription_payments WHERE status = 'verified' AND currency = $5`, [currency]),
    db.query<{ n: number; total: string }>(
      `SELECT count(*)::int AS n, coalesce(sum(amount_minor), 0) AS total FROM subscription_payments
        WHERE status = 'voided' AND currency = $3 AND paid_on BETWEEN $1::date AND $2::date`,
      [range.from, range.to, currency],
    ),
    db.query<{ method: string; n: number; total: string }>(
      `SELECT method, count(*)::int AS n, sum(amount_minor) AS total FROM subscription_payments
        WHERE status = 'verified' AND currency = $3 AND paid_on BETWEEN $1::date AND $2::date
        GROUP BY method ORDER BY sum(amount_minor) DESC`,
      [range.from, range.to, currency],
    ),
  ]);
  const labels: Record<string, string> = { bank_transfer: 'Bank transfer', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', card: 'Card', cash: 'Cash', other: 'Other' };
  return {
    kind: 'sales',
    title: 'Sales report',
    description: 'Verified Premium payments and revenue. Voided payments are not counted.',
    range,
    currency,
    summary: [
      money('revenue', 'Verified revenue', summary.revenueMinor),
      money('previousRevenue', 'Previous period', summary.previousRevenueMinor, 'Same length, just before'),
      count('payments', 'Payments', summary.payments),
      money('average', 'Average payment', summary.averageMinor),
      count('voided', 'Voided payments', voided.rows[0]!.n),
      money('voidedAmount', 'Voided amount', Number(voided.rows[0]!.total), 'Not counted as revenue'),
    ],
    series: {
      columns: [
        { key: 'revenue', label: 'Revenue', format: 'money' },
        { key: 'payments', label: 'Payments', format: 'count' },
      ],
      rows: merge({
        revenue: revenue.map((p) => ({ bucket: p.bucket, value: p.total })),
        payments: revenue.map((p) => ({ bucket: p.bucket, value: p.count })),
      }),
    },
    tables: [
      {
        title: 'By payment method',
        columns: [
          { key: 'method', label: 'Method', format: 'text' },
          { key: 'payments', label: 'Payments', format: 'count' },
          { key: 'revenue', label: 'Revenue', format: 'money' },
        ],
        rows: methods.rows.map((m) => ({ method: labels[m.method] ?? m.method, payments: m.n, revenue: Number(m.total) })),
      },
      ...(summary.otherCurrencies.length
        ? [
            {
              title: 'Other currencies (not included above)',
              columns: [
                { key: 'currency', label: 'Currency', format: 'text' as const },
                { key: 'payments', label: 'Payments', format: 'count' as const },
                { key: 'amount', label: 'Amount', format: 'text' as const },
              ],
              rows: summary.otherCurrencies.map((c) => ({ currency: c.currency, payments: c.payments, amount: moneyText(c.amountMinor)! })),
            },
          ]
        : []),
    ],
  };
}

async function caregiversReport(db: Queryable, range: RangeQuery, currency: string): Promise<Report> {
  const o = await caregiverOverview(db, range);
  const statusLabels: Record<string, string> = {
    active: 'Connected',
    pending: 'Invitation pending',
    declined: 'Declined',
    expired: 'Invitation expired',
    cancelled: 'Invitation cancelled',
    revoked: 'Access removed',
    left: 'Caregiver left',
  };
  return {
    kind: 'caregivers',
    title: 'Caregiver report',
    description: 'Caregiver accounts and connections. No information about what caregivers see or do.',
    range,
    currency,
    summary: [
      count('caregivers', 'Caregiver accounts', o.caregivers, 'Today'),
      count('activeCaregivers', 'Looking after someone', o.activeCaregivers, 'Today'),
      count('patients', 'Patients with a caregiver', o.patientsWithCaregivers, 'Today'),
      count('activeConnections', 'Active connections', o.activeConnections, 'Today'),
      count('newCaregivers', 'New caregivers', o.newCaregivers),
      count('newConnections', 'New connections', o.newConnections),
      count('invitations', 'Invitations sent', o.invitationsSent),
      count('ended', 'Connections ended', o.endedConnections),
    ],
    series: {
      columns: [
        { key: 'newCaregivers', label: 'New caregivers', format: 'count' },
        { key: 'newConnections', label: 'New connections', format: 'count' },
        { key: 'invitations', label: 'Invitations sent', format: 'count' },
        { key: 'ended', label: 'Connections ended', format: 'count' },
      ],
      rows: merge({
        newCaregivers: counts(o.series.newCaregivers),
        newConnections: counts(o.series.newConnections),
        invitations: counts(o.series.invitations),
        ended: counts(o.series.endedConnections),
      }),
    },
    tables: [
      {
        title: 'All connections and invitations by status today',
        columns: [
          { key: 'status', label: 'Status', format: 'text' },
          { key: 'n', label: 'Count', format: 'count' },
        ],
        rows: Object.entries(o.connectionStatus).map(([k, v]) => ({ status: statusLabels[k] ?? k, n: v })),
      },
    ],
  };
}

async function platformReport(db: Queryable, range: RangeQuery, currency: string): Promise<Report> {
  const [totals, sales, registrations, signIns, premiumStarts, connections, revenue] = await Promise.all([
    db.query<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM users WHERE status <> 'deleted') AS accounts,
              (SELECT count(*)::int FROM users WHERE ${inRange('created_at', 1, 2, 3)}) AS registered,
              (SELECT count(*)::int FROM sessions WHERE ${inRange('created_at', 1, 2, 3)}) AS sign_ins,
              (SELECT count(DISTINCT user_id)::int FROM sessions WHERE ${inRange('created_at', 1, 2, 3)}) AS active_users,
              (SELECT count(*)::int FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted' AND ${premiumNowSql('s')}) AS premium,
              (SELECT count(*)::int FROM care_links WHERE accepted_at IS NOT NULL AND ${inRange('accepted_at', 1, 2, 3)}) AS connections`,
      [range.from, range.to, range.tz],
    ),
    salesSummary(db, range),
    countByBucket(db, range, `SELECT created_at AS at FROM users`),
    countByBucket(db, range, `SELECT created_at AS at FROM sessions`),
    countByBucket(db, range, `SELECT at FROM subscription_history WHERE action = 'activated'`),
    countByBucket(db, range, `SELECT accepted_at AS at FROM care_links WHERE accepted_at IS NOT NULL`),
    sumByBucket(db, range, `SELECT (paid_on::timestamp AT TIME ZONE $4) AS at, amount_minor AS value FROM subscription_payments WHERE status = 'verified' AND currency = $5`, [currency]),
  ]);
  const t = totals.rows[0]!;
  return {
    kind: 'platform',
    title: 'Platform report',
    description: 'Overall use of Carevia: accounts, sign-ins, Premium, caregivers and revenue. No medical data.',
    range,
    currency,
    summary: [
      count('accounts', 'Registered accounts', t.accounts!, 'Today'),
      count('premium', 'On Premium', t.premium!, 'Today'),
      count('registered', 'New registrations', t.registered!),
      count('activeUsers', 'Users who signed in', t.active_users!),
      count('signIns', 'Sign-ins', t.sign_ins!),
      count('connections', 'New caregiver connections', t.connections!),
      money('revenue', 'Verified revenue', sales.revenueMinor),
    ],
    series: {
      columns: [
        { key: 'registrations', label: 'New registrations', format: 'count' },
        { key: 'signIns', label: 'Sign-ins', format: 'count' },
        { key: 'premiumStarts', label: 'Premium started', format: 'count' },
        { key: 'connections', label: 'New connections', format: 'count' },
        { key: 'revenue', label: 'Revenue', format: 'money' },
      ],
      rows: merge({
        registrations: counts(registrations),
        signIns: counts(signIns),
        premiumStarts: counts(premiumStarts),
        connections: counts(connections),
        revenue: revenue.map((p) => ({ bucket: p.bucket, value: p.total })),
      }),
    },
    tables: [],
  };
}

const BUILDERS: Record<ReportKind, (db: Queryable, range: RangeQuery, currency: string) => Promise<Report>> = {
  users: usersReport,
  subscriptions: subscriptionsReport,
  sales: salesReport,
  caregivers: caregiversReport,
  platform: platformReport,
};

export async function buildReport(db: Queryable, kind: ReportKind, range: RangeQuery): Promise<Report> {
  return BUILDERS[kind](db, range, await premiumCurrency(db));
}

/* ---------- CSV ---------- */

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (= + - @, tab,
 * carriage return) is prefixed with ' so it is shown, not executed.
 */
export function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}


export function reportCsv(r: Report): string {
  const value = (format: string, v: number | string | null | undefined) =>
    v === undefined ? null : format === 'money' && typeof v === 'number' ? moneyText(v) : format === 'decimal' && typeof v === 'number' ? v.toFixed(2) : v;
  const label = (c: { label: string; format: string }) => (c.format === 'money' ? `${c.label} (${r.currency})` : c.label);
  const lines: (string | number | null)[][] = [
    [r.title],
    ['From', r.range.from],
    ['To', r.range.to],
    ['Time zone', r.range.tz],
    [],
    ['Summary'],
    ...r.summary.map((s) => [label(s), value(s.format, s.value), s.note ?? null]),
    [],
    [`Per ${r.range.granularity}`],
    ['Period starting', ...r.series.columns.map(label)],
    ...r.series.rows.map((row) => [row.bucket, ...r.series.columns.map((c) => value(c.format, row[c.key]))]),
  ];
  for (const t of r.tables) {
    lines.push([], [t.title], t.columns.map(label), ...t.rows.map((row) => t.columns.map((c) => value(c.format, row[c.key]))));
  }
  // BOM so Excel reads the file as UTF-8.
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const kindParam = z.enum(REPORT_KINDS);

export function adminReportsRoutes(db: Db): Router {
  const router = Router();

  const parse = (req: Request) => {
    const kind = kindParam.safeParse(req.params.kind);
    if (!kind.success) throw notFound('This report does not exist.');
    return { kind: kind.data, range: rangeQuery.parse(req.query) };
  };

  router.get('/:kind', async (req, res) => {
    const { kind, range } = parse(req);
    res.json(await buildReport(db, kind, range));
  });

  // A download takes data out of the dashboard, so it is recorded.
  router.get('/:kind/export', async (req, res) => {
    const admin = currentAdmin(req);
    const { kind, range } = parse(req);
    const report = await buildReport(db, kind, range);
    await recordAudit(db, req, {
      admin,
      action: 'report.export',
      target: { type: 'report', id: kind, label: report.title },
      result: 'success',
      details: { from: range.from, to: range.to, format: 'csv' },
    });
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="carevia-${kind}-report-${range.from}-to-${range.to}.csv"`)
      .set('Cache-Control', 'no-store')
      .send(reportCsv(report));
  });

  return router;
}

import { Router } from 'express';
import { z } from 'zod';

import type { Db } from '../db.js';
import { iso } from '../db.js';
import { ApiError, conflict, notFound } from '../http/errors.js';
import { recordAudit } from './audit.js';
import {
  PLAN_CURRENCIES,
  PLAN_FEATURES,
  PLAN_LIMITS_ENFORCED,
  PLAN_LIMITS_NOTE,
  PLAN_PERIODS,
  planCondition,
  SUBSCRIPTIONS_AVAILABLE,
  SUBSCRIPTIONS_UNAVAILABLE_REASON,
  type PlanName,
} from './plans.js';
import { currentAdmin, requireRole } from './session.js';

/**
 * Plans (Module 8).
 *
 *   GET   /admin/plans        both plans: price, features, benefits, accounts on each
 *   PATCH /admin/plans/:code  change name, description, benefits, price,
 *                             currency, period (super administrators only; audited)
 *
 * Basic is always free: its name, description and benefits can change, never
 * its price. Premium has no price until a super administrator sets one. A
 * price is what NEW subscriptions will cost, never a revenue figure: editing
 * a plan never changes a running subscription or a recorded payment.
 *
 * Features (what the app does) come from code and can't be edited here.
 * Benefits (db/06-plan-benefits.sql) are the admin's own short selling points.
 */

interface PlanRow {
  code: PlanName;
  name: string;
  description: string;
  price_minor: string | number | null;
  currency: string;
  period_months: number | null;
  updated_at: unknown;
  updated_by_name: string | null;
  updated_by_email: string | null;
  /** NULL when db/06-plan-benefits.sql hasn't run yet. */
  benefits: unknown;
}

const MAX_PRICE_MINOR = 100_000_000_00; // 100 million in major units: a typo guard, not a business rule.

export const MAX_BENEFITS = 12;

const benefitList = z
  .array(z.string().trim().min(3, 'Each benefit needs at least 3 characters').max(100, 'Keep each benefit under 100 characters'))
  .max(MAX_BENEFITS, `At most ${MAX_BENEFITS} benefits`)
  .refine((list) => new Set(list.map((b) => b.toLowerCase())).size === list.length, 'Each benefit must be different');

const updateBody = z
  .object({
    name: z.string().trim().min(2, 'Use at least 2 characters').max(40, 'Use 40 characters or fewer'),
    description: z.string().trim().min(10).max(300),
    benefits: benefitList,
    priceMinor: z.number().int().min(1).max(MAX_PRICE_MINOR),
    currency: z.enum(PLAN_CURRENCIES),
    periodMonths: z
      .number()
      .int()
      .refine((n) => (PLAN_PERIODS as readonly number[]).includes(n), 'The period must be 1, 3, 6 or 12 months'),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

/** A missing table is a setup step, not a crash. */
function plansNotSetUp(error: unknown): never {
  if ((error as { code?: string })?.code === '42P01') {
    throw new ApiError(503, 'plans_not_set_up', 'Plans are not set up in the database yet: run db/04-plans.sql.');
  }
  throw error;
}

export function adminPlansRoutes(db: Db): Router {
  const router = Router();

  const load = async (code?: PlanName) => {
    const { rows } = await db
      .query<PlanRow>(
        // to_jsonb(p) -> 'benefits' is NULL (not an error) before db/06 has run.
        `SELECT p.code, p.name, p.description, p.price_minor, p.currency, p.period_months, p.updated_at, to_jsonb(p) -> 'benefits' AS benefits,
                a.full_name AS updated_by_name, a.email AS updated_by_email
           FROM plans p LEFT JOIN admin_users a ON a.id = p.updated_by_admin_id
          ${code ? 'WHERE p.code = $1' : ''}
          ORDER BY CASE p.code WHEN 'basic' THEN 0 ELSE 1 END`,
        code ? [code] : [],
      )
      .catch(plansNotSetUp);
    return rows;
  };

  const accountsOn = async (plan: PlanName): Promise<number | null> => {
    if (plan === 'premium' && !SUBSCRIPTIONS_AVAILABLE) return null;
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM users u WHERE u.status <> 'deleted' AND ${planCondition(plan, 'u')}`);
    return rows[0]!.n;
  };

  const toPlan = async (r: PlanRow) => ({
    code: r.code,
    name: r.name,
    description: r.description,
    free: r.code === 'basic',
    priceMinor: r.price_minor === null ? null : Number(r.price_minor),
    currency: r.currency,
    periodMonths: r.period_months,
    features: PLAN_FEATURES.filter((f) => f.plan === r.code).map(({ plan: _plan, ...f }) => f),
    /** null: the benefits column isn't set up yet (db/06-plan-benefits.sql). */
    benefits: Array.isArray(r.benefits) ? (r.benefits as unknown[]).filter((b): b is string => typeof b === 'string') : null,
    accounts: await accountsOn(r.code),
    accountsUnavailableReason: r.code === 'premium' && !SUBSCRIPTIONS_AVAILABLE ? SUBSCRIPTIONS_UNAVAILABLE_REASON : null,
    updatedAt: iso(r.updated_at),
    updatedBy: r.updated_by_email ? { name: r.updated_by_name ?? '', email: r.updated_by_email } : null,
  });

  router.get('/', async (_req, res) => {
    const rows = await load();
    res.json({
      plans: await Promise.all(rows.map(toPlan)),
      limitsEnforced: PLAN_LIMITS_ENFORCED,
      limitsNote: PLAN_LIMITS_ENFORCED ? null : PLAN_LIMITS_NOTE,
      currencies: PLAN_CURRENCIES,
      periods: PLAN_PERIODS,
      maxBenefits: MAX_BENEFITS,
    });
  });

  router.patch('/:code', requireRole('super_admin'), async (req, res) => {
    const admin = currentAdmin(req);
    const code = z.enum(['basic', 'premium']).safeParse(req.params.code);
    if (!code.success) throw notFound('This plan does not exist.');
    const body = updateBody.parse(req.body);
    const before = (await load(code.data))[0];
    if (!before) throw notFound('This plan does not exist.');

    if (code.data === 'basic' && (body.priceMinor !== undefined || body.currency !== undefined || body.periodMonths !== undefined)) {
      throw conflict('Basic is the free plan: it has no price.', 'basic_is_free');
    }
    const beforeBenefits = Array.isArray(before.benefits) ? (before.benefits as string[]) : null;
    if (body.benefits !== undefined && beforeBenefits === null) {
      throw new ApiError(503, 'database_update_needed', 'Plan benefits need a database update: run db/06-plan-benefits.sql (see backend/README.md).');
    }
    if (body.name !== undefined) {
      const { rows: same } = await db.query(`SELECT 1 FROM plans WHERE code <> $1 AND lower(name) = lower($2)`, [code.data, body.name]);
      if (same.length) throw conflict('The other plan already has this name.', 'duplicate_plan_name');
    }
    // A price needs a period, and the other way round, before Premium can be sold.
    const next = {
      name: body.name ?? before.name,
      description: body.description ?? before.description,
      benefits: body.benefits ?? beforeBenefits,
      priceMinor: body.priceMinor ?? (before.price_minor === null ? null : Number(before.price_minor)),
      currency: body.currency ?? before.currency,
      periodMonths: body.periodMonths ?? before.period_months,
    };
    if (code.data === 'premium' && (next.priceMinor === null) !== (next.periodMonths === null)) {
      throw new ApiError(400, 'incomplete_price', 'Set both the price and how long it lasts.');
    }

    // Old and new values: prices are not personal data, and the history matters.
    const details: Record<string, string | number | null> = {};
    const note = (field: string, from: string | number | null, to: string | number | null) => {
      if (from !== to) {
        details[`${field}From`] = from;
        details[`${field}To`] = to;
      }
    };
    note('priceMinor', before.price_minor === null ? null : Number(before.price_minor), next.priceMinor);
    note('currency', before.currency, next.currency);
    note('periodMonths', before.period_months, next.periodMonths);
    note('name', before.name, next.name);
    if (before.description !== next.description) details.descriptionChanged = 1;
    if (JSON.stringify(beforeBenefits) !== JSON.stringify(next.benefits)) {
      details.benefitsBefore = beforeBenefits?.length ?? 0;
      details.benefitsAfter = next.benefits?.length ?? 0;
    }

    if (Object.keys(details).length) {
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE plans SET name = $2, description = $3, price_minor = $4, currency = $5, period_months = $6, updated_at = now(), updated_by_admin_id = $7
            WHERE code = $1`,
          [code.data, next.name, next.description, next.priceMinor, next.currency, next.periodMonths, admin.id],
        );
        if (body.benefits !== undefined) {
          await tx.query(`UPDATE plans SET benefits = $2::jsonb WHERE code = $1`, [code.data, JSON.stringify(next.benefits)]);
        }
        await recordAudit(tx, req, { admin, action: 'plan.update', target: { type: 'plan', id: code.data, label: next.name }, result: 'success', details });
      });
    }
    res.json(await toPlan((await load(code.data))[0]!));
  });

  return router;
}

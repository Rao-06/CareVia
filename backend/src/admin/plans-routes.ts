import { Router } from 'express';
import { z } from 'zod';

import type { Db, Queryable } from '../db.js';
import { iso } from '../db.js';
import { plansEnabled } from '../domain/plan.js';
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
 *   GET    /admin/plans           every plan (Basic and each Premium offer), and whether plans are on
 *   POST   /admin/plans           add a Premium offer, e.g. "Premium Yearly"
 *   PATCH  /admin/plans/:code     change name, description, benefits, price, currency, period, shown/hidden
 *   DELETE /admin/plans/:code     delete an offer nobody has asked to pay for
 *   PUT    /admin/plans/settings  { plansEnabled }: off = every feature free for everyone
 *
 * Changes are for super administrators only, and audited.
 *
 * Basic is always free and always shown: its name, description and benefits
 * can change, never its price. Every other plan is a Premium offer: they all
 * unlock the same Premium features, and differ in name, price, period and
 * benefits. The main "premium" plan can be hidden but not deleted. A price is
 * what NEW subscriptions will cost, never a revenue figure: editing a plan
 * never changes a running subscription or a recorded payment.
 *
 * Features (what the app does) come from code and can't be edited here.
 * Benefits (db/06-plan-benefits.sql) are the admin's own short selling points.
 */

interface PlanRow {
  code: string;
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
  /** NULL before db/13-plan-offers-and-free-mode.sql. */
  active: unknown;
  sort_order: unknown;
}

const MAX_PRICE_MINOR = 100_000_000_00; // 100 million in major units: a typo guard, not a business rule.

export const MAX_BENEFITS = 12;
/** At most this many Premium offers, so the app's plan screen stays readable. */
export const MAX_OFFERS = 6;

const benefitList = z
  .array(z.string().trim().min(3, 'Each benefit needs at least 3 characters').max(100, 'Keep each benefit under 100 characters'))
  .max(MAX_BENEFITS, `At most ${MAX_BENEFITS} benefits`)
  .refine((list) => new Set(list.map((b) => b.toLowerCase())).size === list.length, 'Each benefit must be different');

const fields = {
  name: z.string().trim().min(2, 'Use at least 2 characters').max(40, 'Use 40 characters or fewer'),
  description: z.string().trim().min(10).max(300),
  benefits: benefitList,
  priceMinor: z.number().int().min(1).max(MAX_PRICE_MINOR),
  currency: z.enum(PLAN_CURRENCIES),
  periodMonths: z
    .number()
    .int()
    .refine((n) => (PLAN_PERIODS as readonly number[]).includes(n), 'The period must be 1, 3, 6 or 12 months'),
};

const updateBody = z
  .object({ ...fields, active: z.boolean() })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

/** A new offer is sold straight away, so it needs its price and period. */
const createBody = z.object({ ...fields, benefits: benefitList.default([]) });

const settingsBody = z.object({ plansEnabled: z.boolean() });

const codeParam = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/);

function plansNotSetUp(error: unknown): never {
  if ((error as { code?: string })?.code === '42P01') {
    throw new ApiError(503, 'plans_not_set_up', 'Plans are not set up in the database yet: run db/04-plans.sql.');
  }
  throw error;
}

const offersNeedUpdate = () =>
  new ApiError(503, 'database_update_needed', 'Extra Premium offers need a database update: run db/13-plan-offers-and-free-mode.sql (see backend/README.md).');

/** "Premium Yearly" → "premium-yearly" (made unique by the caller). */
const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'offer';

async function hasOffersColumns(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(`SELECT to_regclass('public.app_settings') IS NOT NULL AS ok`);
  return Boolean(rows[0]?.ok);
}

export function adminPlansRoutes(db: Db): Router {
  const router = Router();

  const load = async (code?: string) => {
    const { rows } = await db
      .query<PlanRow>(
        // to_jsonb(p): columns from later updates (benefits: db/06; active, sort_order: db/13) are NULL, not an error, before they run.
        `SELECT p.code, p.name, p.description, p.price_minor, p.currency, p.period_months, p.updated_at,
                to_jsonb(p) -> 'benefits' AS benefits, to_jsonb(p) -> 'active' AS active, to_jsonb(p) -> 'sort_order' AS sort_order,
                a.full_name AS updated_by_name, a.email AS updated_by_email
           FROM plans p LEFT JOIN admin_users a ON a.id = p.updated_by_admin_id
          ${code ? 'WHERE p.code = $1' : ''}
          ORDER BY CASE p.code WHEN 'basic' THEN 0 WHEN 'premium' THEN 1 ELSE 2 END,
                   COALESCE((to_jsonb(p) ->> 'sort_order')::int, 0), p.name`,
        code ? [code] : [],
      )
      .catch(plansNotSetUp);
    return rows;
  };

  /**
   * Accounts on a plan right now. Basic: everyone without Premium. The main
   * Premium plan: every Premium account. Another offer: Premium accounts whose
   * latest approved payment request was for it.
   */
  const accountsOn = async (code: string): Promise<number | null> => {
    if (code !== 'basic' && !SUBSCRIPTIONS_AVAILABLE) return null;
    if (code === 'basic' || code === 'premium') {
      const plan: PlanName = code;
      const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM users u WHERE u.status <> 'deleted' AND ${planCondition(plan, 'u')}`);
      return rows[0]!.n;
    }
    const { rows } = await db
      .query<{ n: number }>(
        `SELECT count(*)::int AS n FROM users u
          WHERE u.status <> 'deleted' AND ${planCondition('premium', 'u')}
            AND (SELECT r.plan_code FROM payment_requests r WHERE r.user_id = u.id AND r.status = 'approved'
                  ORDER BY r.reviewed_at DESC LIMIT 1) = $1`,
        [code],
      )
      .catch(() => ({ rows: [{ n: 0 }] }));
    return rows[0]!.n;
  };

  /** Payment requests that name this offer: it can then only be hidden, not deleted. */
  const requestsFor = async (code: string): Promise<number> => {
    if (code === 'basic' || code === 'premium') return 0;
    const { rows } = await db
      .query<{ n: number }>(`SELECT count(*)::int AS n FROM payment_requests WHERE plan_code = $1`, [code])
      .catch(() => ({ rows: [{ n: 0 }] }));
    return rows[0]!.n;
  };

  const toPlan = async (r: PlanRow) => {
    const tier: PlanName = r.code === 'basic' ? 'basic' : 'premium';
    const requests = await requestsFor(r.code);
    return {
      code: r.code,
      tier,
      /** The main Premium plan: always exists, can be hidden but not deleted. */
      main: r.code === 'basic' || r.code === 'premium',
      name: r.name,
      description: r.description,
      free: tier === 'basic',
      active: r.code === 'basic' || r.active !== false,
      priceMinor: r.price_minor === null ? null : Number(r.price_minor),
      currency: r.currency,
      periodMonths: r.period_months,
      features: PLAN_FEATURES.filter((f) => f.plan === tier).map(({ plan: _plan, ...f }) => f),
      /** null: the benefits column isn't set up yet (db/06-plan-benefits.sql). */
      benefits: Array.isArray(r.benefits) ? (r.benefits as unknown[]).filter((b): b is string => typeof b === 'string') : null,
      accounts: await accountsOn(r.code),
      accountsUnavailableReason: tier === 'premium' && !SUBSCRIPTIONS_AVAILABLE ? SUBSCRIPTIONS_UNAVAILABLE_REASON : null,
      paymentRequests: requests,
      deletable: tier === 'premium' && r.code !== 'premium' && requests === 0,
      updatedAt: iso(r.updated_at),
      updatedBy: r.updated_by_email ? { name: r.updated_by_name ?? '', email: r.updated_by_email } : null,
    };
  };

  const nameTaken = async (name: string, except?: string) => {
    const { rows } = await db.query(`SELECT 1 FROM plans WHERE ($1::text IS NULL OR code <> $1) AND lower(name) = lower($2)`, [except ?? null, name]);
    return rows.length > 0;
  };

  router.get('/', async (_req, res) => {
    const rows = await load();
    res.json({
      plans: await Promise.all(rows.map(toPlan)),
      plansEnabled: await plansEnabled(db),
      offersAvailable: await hasOffersColumns(db),
      maxOffers: MAX_OFFERS,
      limitsEnforced: PLAN_LIMITS_ENFORCED,
      limitsNote: PLAN_LIMITS_ENFORCED ? null : PLAN_LIMITS_NOTE,
      currencies: PLAN_CURRENCIES,
      periods: PLAN_PERIODS,
      maxBenefits: MAX_BENEFITS,
    });
  });

  router.put('/settings', requireRole('super_admin'), async (req, res) => {
    const admin = currentAdmin(req);
    const { plansEnabled: enabled } = settingsBody.parse(req.body);
    if (!(await hasOffersColumns(db))) throw offersNeedUpdate();
    const before = await plansEnabled(db);
    if (before !== enabled) {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO app_settings (key, value, updated_at, updated_by_admin_id) VALUES ('plans_enabled', $1::jsonb, now(), $2)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by_admin_id = EXCLUDED.updated_by_admin_id`,
          [JSON.stringify(enabled), admin.id],
        );
        await recordAudit(tx, req, {
          admin,
          action: enabled ? 'plan.plans_on' : 'plan.plans_off',
          target: { type: 'setting', id: 'plans_enabled', label: 'Plans' },
          result: 'success',
          details: { plansEnabled: enabled },
        });
      });
    }
    res.json({ plansEnabled: enabled });
  });

  router.post('/', requireRole('super_admin'), async (req, res) => {
    const admin = currentAdmin(req);
    const body = createBody.parse(req.body);
    if (!(await hasOffersColumns(db))) throw offersNeedUpdate();
    const { rows: count } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM plans WHERE code <> 'basic'`);
    if ((count[0]?.n ?? 0) >= MAX_OFFERS) throw conflict(`There can be at most ${MAX_OFFERS} Premium offers. Delete or edit one first.`, 'too_many_plans');
    if (await nameTaken(body.name)) throw conflict('Another plan already has this name.', 'duplicate_plan_name');

    let code = slug(body.name);
    if (code === 'basic' || code === 'premium' || code.length < 2) code = `premium-${code}`.slice(0, 40);
    for (let n = 2; (await load(code)).length > 0; n++) code = `${slug(body.name).slice(0, 34)}-${n}`;

    await db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO plans (code, name, description, price_minor, currency, period_months, benefits, active, sort_order, updated_at, updated_by_admin_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, true,
                 (SELECT COALESCE(max(sort_order), 0) + 1 FROM plans), now(), $8)`,
        [code, body.name, body.description, body.priceMinor, body.currency, body.periodMonths, JSON.stringify(body.benefits), admin.id],
      );
      await recordAudit(tx, req, {
        admin,
        action: 'plan.create',
        target: { type: 'plan', id: code, label: body.name },
        result: 'success',
        details: { priceMinor: body.priceMinor, currency: body.currency, periodMonths: body.periodMonths },
      });
    });
    res.status(201).json(await toPlan((await load(code))[0]!));
  });

  router.patch('/:code', requireRole('super_admin'), async (req, res) => {
    const admin = currentAdmin(req);
    const code = codeParam.safeParse(req.params.code);
    if (!code.success) throw notFound('This plan does not exist.');
    const body = updateBody.parse(req.body);
    const before = (await load(code.data))[0];
    if (!before) throw notFound('This plan does not exist.');
    const isBasic = code.data === 'basic';

    if (isBasic && (body.priceMinor !== undefined || body.currency !== undefined || body.periodMonths !== undefined)) {
      throw conflict('Basic is the free plan: it has no price.', 'basic_is_free');
    }
    if (isBasic && body.active === false) throw conflict('Basic is the free plan and is always shown.', 'basic_always_shown');
    if (body.active !== undefined && before.active === null) throw offersNeedUpdate();
    const beforeBenefits = Array.isArray(before.benefits) ? (before.benefits as string[]) : null;
    if (body.benefits !== undefined && beforeBenefits === null) {
      throw new ApiError(503, 'database_update_needed', 'Plan benefits need a database update: run db/06-plan-benefits.sql (see backend/README.md).');
    }
    if (body.name !== undefined && (await nameTaken(body.name, code.data))) {
      throw conflict('Another plan already has this name.', 'duplicate_plan_name');
    }
    const beforeActive = before.active !== false;
    // A price needs a period, and the other way round, before an offer can be sold.
    const next = {
      name: body.name ?? before.name,
      description: body.description ?? before.description,
      benefits: body.benefits ?? beforeBenefits,
      priceMinor: body.priceMinor ?? (before.price_minor === null ? null : Number(before.price_minor)),
      currency: body.currency ?? before.currency,
      periodMonths: body.periodMonths ?? before.period_months,
      active: body.active ?? beforeActive,
    };
    if (!isBasic && (next.priceMinor === null) !== (next.periodMonths === null)) {
      throw new ApiError(400, 'incomplete_price', 'Set both the price and how long it lasts.');
    }

    // Old and new values: prices are not personal data, and the history matters.
    const details: Record<string, string | number | boolean | null> = {};
    const note = (field: string, from: string | number | boolean | null, to: string | number | boolean | null) => {
      if (from !== to) {
        details[`${field}From`] = from;
        details[`${field}To`] = to;
      }
    };
    note('priceMinor', before.price_minor === null ? null : Number(before.price_minor), next.priceMinor);
    note('currency', before.currency, next.currency);
    note('periodMonths', before.period_months, next.periodMonths);
    note('name', before.name, next.name);
    note('shown', beforeActive, next.active);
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
        if (body.active !== undefined && body.active !== beforeActive) {
          await tx.query(`UPDATE plans SET active = $2 WHERE code = $1`, [code.data, next.active]);
        }
        await recordAudit(tx, req, { admin, action: 'plan.update', target: { type: 'plan', id: code.data, label: next.name }, result: 'success', details });
      });
    }
    res.json(await toPlan((await load(code.data))[0]!));
  });

  router.delete('/:code', requireRole('super_admin'), async (req, res) => {
    const admin = currentAdmin(req);
    const code = codeParam.safeParse(req.params.code);
    if (!code.success) throw notFound('This plan does not exist.');
    const before = (await load(code.data))[0];
    if (!before) throw notFound('This plan does not exist.');
    if (code.data === 'basic') throw conflict('Basic is the free plan and can’t be deleted.', 'basic_always_shown');
    if (code.data === 'premium') {
      throw conflict('The main Premium plan can’t be deleted. Hide it instead, or turn plans off to make everything free.', 'main_plan');
    }
    if ((await requestsFor(code.data)) > 0) {
      throw conflict('People have asked to pay for this plan, so its history must be kept. Hide it instead.', 'plan_in_use');
    }
    await db.transaction(async (tx) => {
      await tx.query(`DELETE FROM plans WHERE code = $1`, [code.data]);
      await recordAudit(tx, req, { admin, action: 'plan.delete', target: { type: 'plan', id: code.data, label: before.name }, result: 'success' });
    });
    res.status(204).end();
  });

  return router;
}

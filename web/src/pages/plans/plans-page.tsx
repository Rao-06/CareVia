import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleDashed,
  Crown,
  Eye,
  EyeOff,
  Gift,
  HelpCircle,
  Info,
  Leaf,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';

import { ErrorState, LoadingState, useToast } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { Badge, Button, Card, ConfirmDialog, Drawer, Field, IconButton, Input, PlanBadge, Select, Textarea } from '@/components/ui';
import { useCurrentAdmin } from '@/features/auth/admin-session';
import {
  createPlan,
  deletePlan,
  getPlans,
  periodLabel,
  periodName,
  planStatus,
  setPlansEnabled,
  updatePlan,
  type FeatureAvailability,
  type Plan,
  type PlansResponse,
  type PlanUpdate,
} from '@/features/plans/api';
import { usePlansMode } from '@/features/plans/plans-mode';
import { useApiResource } from '@/hooks/use-api-resource';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { formatDateTime, formatMoney, formatNumber, minorDigits } from '@/utils/format';

/* ---------- Small pieces ---------- */

function AvailabilityBadge({ availability }: { availability: FeatureAvailability }) {
  if (availability === 'in_app') return <Badge tone="success">In the app</Badge>;
  if (availability === 'not_built') return <Badge tone="neutral" icon={<CircleDashed />}>Not built yet</Badge>;
  return <Badge tone="neutral" icon={<HelpCircle />}>Not defined yet</Badge>;
}

function StatusBadge({ plan }: { plan: Plan }) {
  if (!plan.active) return <Badge tone="neutral" icon={<EyeOff />}>Hidden</Badge>;
  const status = planStatus(plan);
  if (status === 'free') return <Badge tone="success">Active · free</Badge>;
  if (status === 'on_sale') return <Badge tone="success">Ready to sell</Badge>;
  return <Badge tone="warning">Price not set</Badge>;
}

function priceText(plan: Plan): string {
  if (plan.free) return 'Free';
  if (plan.priceMinor === null || plan.periodMonths === null) return 'Not set';
  return `${formatMoney(plan.priceMinor, plan.currency)} ${periodLabel(plan.periodMonths)}`;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-control bg-surface-sunken px-3 py-2.5">
      <dt className="text-[11px] font-bold tracking-wide text-ink-secondary uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-bold text-ink">{children}</dd>
    </div>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-bold tracking-wide text-ink-secondary uppercase">{children}</h3>;
}

/* ---------- Overview card ---------- */

function PlanCard({
  plan,
  canEdit,
  onEdit,
  onToggleShown,
  onDelete,
}: {
  plan: Plan;
  canEdit: boolean;
  onEdit: () => void;
  onToggleShown: () => void;
  onDelete: () => void;
}) {
  const premium = plan.tier === 'premium';
  const status = planStatus(plan);
  return (
    <Card className={cn('flex flex-col overflow-hidden', premium && plan.active && 'ring-2 ring-emerald/40', !plan.active && 'opacity-80')}>
      {/* Header band: Premium deep green, Basic mint, so the two are told apart at a glance. */}
      <div className={cn('px-6 pt-6 pb-5', premium ? 'bg-gradient-to-br from-primary-deep to-primary text-white' : 'bg-mint/70 text-ink')}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className={cn('grid size-11 shrink-0 place-items-center rounded-2xl [&_svg]:size-5', premium ? 'bg-white/15 text-white' : 'bg-white text-emerald')}>
              {premium ? <Crown /> : <Leaf />}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-extrabold tracking-tight">{plan.name}</h2>
              <p className={cn('text-xs font-semibold', premium ? 'text-white/70' : 'text-ink-secondary')}>
                {premium ? (plan.main ? 'Paid plan · main Premium offer' : 'Paid plan · extra Premium offer') : 'Free plan'}
              </p>
            </div>
          </div>
          <PlanBadge plan={plan.tier} />
        </div>
        <div className="mt-5">
          {plan.free ? (
            <p>
              <span className="text-4xl font-extrabold tracking-tight">Free</span>
              <span className="ml-2 text-sm text-ink-secondary">always</span>
            </p>
          ) : status === 'on_sale' ? (
            <p>
              <span className="text-4xl font-extrabold tracking-tight">{formatMoney(plan.priceMinor, plan.currency)}</span>
              <span className="ml-2 text-sm text-white/75">{periodLabel(plan.periodMonths)}</span>
            </p>
          ) : (
            <p className="text-2xl font-extrabold text-white/85">Price not set</p>
          )}
          <p className={cn('mt-1 text-xs', premium ? 'text-white/70' : 'text-ink-secondary')}>
            {plan.free
              ? 'Every account starts here.'
              : status === 'on_sale'
                ? 'What new payments are checked against. Not a revenue figure.'
                : 'A super administrator sets it before Premium can be sold.'}
          </p>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-6 p-6">
        <p className="text-sm text-ink-secondary">{plan.description}</p>

        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Fact label="Status">
            <StatusBadge plan={plan} />
          </Fact>
          <Fact label={premium ? (plan.main ? 'All Premium now' : 'On this offer now') : 'Accounts now'}>
            <span className="inline-flex items-center gap-1.5">
              <Users aria-hidden="true" className="size-3.5 text-emerald" />
              {plan.accounts === null ? 'Not available' : formatNumber(plan.accounts)}
            </span>
          </Fact>
          <Fact label="Billing">{plan.free ? 'None' : plan.periodMonths ? `${periodName(plan.periodMonths)} · ${plan.currency}` : 'Not set'}</Fact>
        </dl>

        <section aria-label={`${plan.name} benefits`}>
          <SectionLabel>Benefits</SectionLabel>
          {plan.benefits === null ? (
            <p className="mt-2 text-sm text-ink-muted">Benefits need a database update (db/06-plan-benefits.sql).</p>
          ) : plan.benefits.length ? (
            <ul className="mt-2 flex flex-col gap-1.5">
              {plan.benefits.map((b) => (
                <li key={b} className="flex items-start gap-2 text-sm text-ink">
                  <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald" />
                  {b}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">{canEdit ? 'None written yet. Add some with “Edit plan”.' : 'None written yet.'}</p>
          )}
        </section>

        <section aria-label={`What the app includes on ${plan.name}`}>
          <SectionLabel>{premium ? 'App features: everything in Basic, plus' : 'App features'}</SectionLabel>
          <ul className="mt-2 flex flex-col">
            {plan.features.map((f) => (
              <li key={f.key} className="flex items-start gap-3 border-b border-line py-2.5 last:border-b-0">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{f.label}</span>
                  <span className="block text-xs text-ink-secondary">{f.description}</span>
                </span>
                <AvailabilityBadge availability={f.availability} />
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-ink-muted">
            {plan.updatedBy ? `Last changed ${formatDateTime(plan.updatedAt)} by ${plan.updatedBy.name || plan.updatedBy.email}` : 'Not changed since setup'}
          </p>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {premium ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={plan.active ? <EyeOff /> : <Eye />}
                  onClick={onToggleShown}
                  aria-label={`${plan.active ? 'Hide' : 'Show'} the ${plan.name} plan in the app`}>
                  {plan.active ? 'Hide' : 'Show'}
                </Button>
              ) : null}
              {plan.deletable ? (
                <Button variant="secondary" size="sm" icon={<Trash2 />} onClick={onDelete} aria-label={`Delete the ${plan.name} plan`} className="text-danger">
                  Delete
                </Button>
              ) : null}
              <Button variant={premium ? 'primary' : 'secondary'} size="sm" icon={<Pencil />} onClick={onEdit} aria-label={`Edit the ${plan.name} plan`}>
                Edit plan
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/* ---------- Edit drawer ---------- */

/** "499", "499.5", "499.50": a positive amount with at most two decimals. */
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

interface FormState {
  name: string;
  description: string;
  price: string;
  currency: string;
  periodMonths: string;
  benefits: string[];
}

type FormErrors = Partial<Record<'name' | 'description' | 'price' | 'periodMonths' | 'newBenefit', string>> & { benefits?: Record<number, string> };

const toForm = (plan: Plan): FormState => ({
  name: plan.name,
  description: plan.description,
  price: plan.priceMinor === null ? '' : (plan.priceMinor / 10 ** minorDigits(plan.currency)).toFixed(minorDigits(plan.currency)),
  currency: plan.currency,
  periodMonths: plan.periodMonths === null ? '' : String(plan.periodMonths),
  benefits: plan.benefits ?? [],
});

function validate(plan: Plan, form: FormState, max: number, creating = false): FormErrors {
  const e: FormErrors = {};
  const name = form.name.trim();
  if (name.length < 2) e.name = 'Use at least 2 characters.';
  else if (name.length > 40) e.name = 'Use 40 characters or fewer.';
  const description = form.description.trim();
  if (description.length < 10) e.description = 'Write at least 10 characters.';
  else if (description.length > 300) e.description = 'Use 300 characters or fewer.';
  if (!plan.free) {
    const price = form.price.trim();
    if (price && (!AMOUNT.test(price) || Number(price) <= 0)) e.price = 'Enter an amount above zero, like 499 or 499.50.';
    else if (!price && plan.priceMinor !== null) e.price = 'A price that has been set can be changed, but not removed.';
    else if (!price && form.periodMonths) e.price = 'Enter the price for this period.';
    if (price && !form.periodMonths) e.periodMonths = 'Choose how long one payment lasts.';
    if (creating && !price) e.price = 'A new offer needs a price.';
    if (creating && !form.periodMonths) e.periodMonths = 'Choose how long one payment lasts.';
  }
  const seen = new Map<string, number>();
  const benefitErrors: Record<number, string> = {};
  form.benefits.forEach((b, i) => {
    const t = b.trim();
    if (t.length < 3) benefitErrors[i] = 'At least 3 characters.';
    else if (t.length > 100) benefitErrors[i] = 'Under 100 characters.';
    else if (seen.has(t.toLowerCase())) benefitErrors[i] = 'Already in the list.';
    seen.set(t.toLowerCase(), i);
  });
  if (form.benefits.length > max) benefitErrors[max] = `At most ${max} benefits.`;
  if (Object.keys(benefitErrors).length) e.benefits = benefitErrors;
  return e;
}

/** What changes, in words, for the summary and the confirmation. */
function describeChanges(plan: Plan, update: PlanUpdate): { lines: string[]; risky: boolean; currencyChanged: boolean } {
  const lines: string[] = [];
  let risky = false;
  if (update.name !== undefined) lines.push(`Name: “${plan.name}” → “${update.name}”`);
  if (update.description !== undefined) lines.push('Description updated');
  if (update.priceMinor !== undefined || update.periodMonths !== undefined || update.currency !== undefined) {
    const after = { ...plan, priceMinor: update.priceMinor ?? plan.priceMinor, periodMonths: update.periodMonths ?? plan.periodMonths, currency: update.currency ?? plan.currency };
    lines.push(`Price: ${priceText(plan)} → ${priceText(after)}`);
    risky = true;
  }
  if (update.benefits !== undefined) {
    const before = plan.benefits ?? [];
    const removed = before.filter((b) => !update.benefits!.includes(b));
    const added = update.benefits.filter((b) => !before.includes(b));
    if (added.length) lines.push(`Benefits added: ${added.join(', ')}`);
    if (removed.length) {
      lines.push(`Benefits removed: ${removed.join(', ')}`);
      risky = true;
    }
    if (!added.length && !removed.length) lines.push('Benefits reordered');
  }
  return { lines, risky, currencyChanged: update.currency !== undefined };
}

function EditPlanDrawer({
  plan,
  options,
  creating = false,
  onClose,
  onSaved,
}: {
  plan: Plan;
  options: PlansResponse;
  /** Adding a new Premium offer instead of editing one. */
  creating?: boolean;
  onClose: () => void;
  onSaved: (p: Plan) => void;
}) {
  const [form, setForm] = useState<FormState>(() => toForm(plan));
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [newBenefit, setNewBenefit] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<{ update: PlanUpdate; lines: string[]; currencyChanged: boolean } | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const benefitsReady = plan.benefits !== null;
  const max = options.maxBenefits;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setFormError(null);
  };

  /** Only what changed, so an unchanged field is never sent. */
  function buildUpdate(): PlanUpdate {
    const u: PlanUpdate = {};
    const name = form.name.trim();
    const description = form.description.trim();
    if (name !== plan.name) u.name = name;
    if (description !== plan.description) u.description = description;
    if (!plan.free && form.price.trim()) {
      const priceMinor = Math.round(Number(form.price.trim()) * 10 ** minorDigits(form.currency));
      const periodMonths = Number(form.periodMonths);
      if (priceMinor !== plan.priceMinor || periodMonths !== plan.periodMonths || form.currency !== plan.currency) {
        u.priceMinor = priceMinor;
        u.periodMonths = periodMonths;
        if (form.currency !== plan.currency) u.currency = form.currency;
      }
    }
    const benefits = form.benefits.map((b) => b.trim());
    if (benefitsReady && JSON.stringify(benefits) !== JSON.stringify(plan.benefits)) u.benefits = benefits;
    return u;
  }

  // Any edit counts, even an invalid one, so Save can explain what is wrong.
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(plan));

  async function save(update: PlanUpdate) {
    setBusy(true);
    try {
      if (creating) {
        onSaved(
          await createPlan({
            name: form.name.trim(),
            description: form.description.trim(),
            benefits: form.benefits.map((b) => b.trim()),
            priceMinor: Math.round(Number(form.price.trim()) * 10 ** minorDigits(form.currency)),
            currency: form.currency,
            periodMonths: Number(form.periodMonths),
          }),
        );
      } else {
        onSaved(await updatePlan(plan.code, update));
      }
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validate(plan, form, max, creating);
    setErrors(found);
    if (Object.keys(found).length) {
      setFormError('Please fix the highlighted fields.');
      return;
    }
    const update = buildUpdate();
    if (!creating && !Object.keys(update).length) return onClose();
    const summary = describeChanges(plan, update);
    if (!creating && summary.risky) {
      setConfirming({ update, lines: summary.lines, currencyChanged: summary.currencyChanged });
      return;
    }
    try {
      await save(update);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The plan could not be saved.');
    }
  }

  function addBenefit() {
    const t = newBenefit.trim();
    if (t.length < 3) return setErrors((e) => ({ ...e, newBenefit: 'Write at least 3 characters.' }));
    if (t.length > 100) return setErrors((e) => ({ ...e, newBenefit: 'Keep it under 100 characters.' }));
    if (form.benefits.some((b) => b.trim().toLowerCase() === t.toLowerCase())) return setErrors((e) => ({ ...e, newBenefit: 'That benefit is already in the list.' }));
    set('benefits', [...form.benefits, t]);
    setNewBenefit('');
    setErrors((e) => ({ ...e, newBenefit: undefined }));
  }

  const move = (i: number, by: -1 | 1) => {
    const next = [...form.benefits];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    set('benefits', next);
  };

  const close = () => (dirty ? setDiscarding(true) : onClose());

  return (
    <>
      <Drawer
        open
        onClose={close}
        busy={busy}
        title={creating ? 'Add a Premium offer' : `Edit the ${plan.name} plan`}
        description={
          creating
            ? 'A new way to buy Premium, such as “Premium Yearly”. It unlocks the same Premium features, with its own name, price, period and benefits. It shows in the app as soon as you save.'
            : 'Changes apply from now on. Running subscriptions and recorded payments are never changed, and every save is recorded.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-plan-form" loading={busy} disabled={!dirty}>
              {creating ? 'Add offer' : 'Save changes'}
            </Button>
          </>
        }>
        <form id="edit-plan-form" noValidate onSubmit={submit} className="flex flex-col gap-8">
          {formError ? (
            <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
              {formError}
            </p>
          ) : null}

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-bold text-ink">Plan information</legend>
            <Field label="Plan name" required error={errors.name} hint={creating ? 'For example “Premium Yearly” or “Premium 6 months”. Shown in the app.' : 'Shown in the app and on this page.'}>
              {({ id, describedBy, invalid }) => (
                <Input id={id} value={form.name} maxLength={40} onChange={(e) => set('name', e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoComplete="off" />
              )}
            </Field>
            <Field label="Description" required error={errors.description} hint={`${form.description.trim().length}/300 characters.`}>
              {({ id, describedBy, invalid }) => (
                <Textarea id={id} rows={3} value={form.description} maxLength={300} onChange={(e) => set('description', e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined} />
              )}
            </Field>
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-bold text-ink">Pricing</legend>
            {plan.free ? (
              <p className="flex items-start gap-2 rounded-control bg-surface-sunken px-3 py-2.5 text-sm text-ink-secondary">
                <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                Basic is the free plan, so it has no price. The server enforces this.
              </p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
                  <Field label="Price" error={errors.price}>
                    {({ id, describedBy, invalid }) => (
                      <Input id={id} inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="e.g. 499" aria-describedby={describedBy} aria-invalid={invalid || undefined} autoComplete="off" />
                    )}
                  </Field>
                  <Field label="Currency">
                    {({ id }) => (
                      <Select id={id} value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                        {options.currencies.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </div>
                <Field label="Billing period: one payment lasts" error={errors.periodMonths}>
                  {({ id, describedBy, invalid }) => (
                    <Select id={id} value={form.periodMonths} onChange={(e) => set('periodMonths', e.target.value)} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
                      <option value="">Choose…</option>
                      {options.periods.map((m) => (
                        <option key={m} value={m}>
                          {periodName(m)}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <p className="flex items-start gap-2 text-xs text-ink-secondary">
                  <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                  The price is suggested when you record a payment. Changing it doesn’t touch anyone’s current Premium days or past payments.
                </p>
              </>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 flex w-full items-baseline justify-between gap-2 text-sm font-bold text-ink">
              Benefits
              <span className="text-xs font-semibold text-ink-secondary">
                {form.benefits.length}/{max}
              </span>
            </legend>
            <p className="text-xs text-ink-secondary">Short selling points for this plan, written by you. They don’t switch anything on in the app.</p>
            {!benefitsReady ? (
              <p className="rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning ring-1 ring-warning/20">
                Benefits need a database update first: run <span className="font-mono text-xs">db/06-plan-benefits.sql</span> (see backend/README.md).
              </p>
            ) : (
              <>
                {form.benefits.length ? (
                  <ol className="flex flex-col gap-2">
                    {form.benefits.map((b, i) => (
                      <li key={i} className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={b}
                            maxLength={100}
                            aria-label={`Benefit ${i + 1}`}
                            aria-invalid={errors.benefits?.[i] ? true : undefined}
                            onChange={(e) => {
                              const next = [...form.benefits];
                              next[i] = e.target.value;
                              set('benefits', next);
                            }}
                          />
                          <IconButton size="sm" label={`Move benefit ${i + 1} up`} icon={<ArrowUp />} disabled={i === 0} onClick={() => move(i, -1)} />
                          <IconButton size="sm" label={`Move benefit ${i + 1} down`} icon={<ArrowDown />} disabled={i === form.benefits.length - 1} onClick={() => move(i, 1)} />
                          <IconButton
                            size="sm"
                            label={`Remove benefit ${i + 1}`}
                            icon={<Trash2 />}
                            className="hover:text-danger"
                            onClick={() => set('benefits', form.benefits.filter((_, j) => j !== i))}
                          />
                        </div>
                        {errors.benefits?.[i] ? <p className="text-xs font-medium text-danger">{errors.benefits[i]}</p> : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="rounded-control border border-dashed border-line-strong px-3 py-3 text-center text-sm text-ink-muted">No benefits yet.</p>
                )}
                {form.benefits.length < max ? (
                  <Field label="Add a benefit" error={errors.newBenefit} hideLabel>
                    {({ id, describedBy, invalid }) => (
                      <div className="flex gap-2">
                        <Input
                          id={id}
                          value={newBenefit}
                          maxLength={100}
                          placeholder="e.g. Priority support"
                          aria-describedby={describedBy}
                          aria-invalid={invalid || undefined}
                          onChange={(e) => {
                            setNewBenefit(e.target.value);
                            setErrors((x) => ({ ...x, newBenefit: undefined }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addBenefit();
                            }
                          }}
                        />
                        <Button variant="secondary" icon={<Plus />} onClick={addBenefit}>
                          Add
                        </Button>
                      </div>
                    )}
                  </Field>
                ) : null}
              </>
            )}
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-sm font-bold text-ink">App features</legend>
            <p className="mb-2 text-xs text-ink-secondary">
              What the mobile app does on this plan. These follow how the app is built, so they can’t be switched here; changing one needs an app update.
            </p>
            <ul className="flex flex-col rounded-control bg-surface-sunken px-3">
              {plan.features.map((f) => (
                <li key={f.key} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm last:border-b-0">
                  <span className="font-semibold text-ink">{f.label}</span>
                  <AvailabilityBadge availability={f.availability} />
                </li>
              ))}
            </ul>
          </fieldset>
        </form>
      </Drawer>

      <ConfirmDialog
        open={confirming !== null}
        onCancel={() => setConfirming(null)}
        tone="primary"
        title="Save these changes?"
        confirmLabel="Save changes"
        message={
          confirming ? (
            <div className="flex flex-col gap-3">
              <ul className="list-disc pl-5 text-ink">
                {confirming.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <p>Running subscriptions keep their end dates, and recorded payments don’t change.</p>
              {confirming.currencyChanged ? (
                <p className="font-semibold text-warning">
                  New payments will have to be recorded in {form.currency}. Earlier payments in {plan.currency} stay on record but are listed separately in sales.
                </p>
              ) : null}
            </div>
          ) : null
        }
        onConfirm={async () => {
          await save(confirming!.update);
          setConfirming(null);
        }}
      />

      <ConfirmDialog
        open={discarding}
        onCancel={() => setDiscarding(false)}
        tone="danger"
        title="Discard your changes?"
        message="The changes you made to this plan haven’t been saved."
        confirmLabel="Discard"
        onConfirm={() => {
          setDiscarding(false);
          onClose();
        }}
      />
    </>
  );
}

/* ---------- Plans on/off ---------- */

function PlansSwitch({ enabled, canEdit, available, onChange }: { enabled: boolean; canEdit: boolean; available: boolean; onChange: (next: boolean) => void }) {
  return (
    <Card className={cn('flex flex-col gap-4 p-5 sm:flex-row sm:items-center', !enabled && 'ring-2 ring-emerald/40')}>
      <span
        aria-hidden="true"
        className={cn('grid size-11 shrink-0 place-items-center rounded-2xl [&_svg]:size-5', enabled ? 'bg-mint text-primary' : 'bg-primary text-white')}>
        {enabled ? <Crown /> : <Gift />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="plans-switch-label" className="text-base font-extrabold text-ink">
          {enabled ? 'Plans are on' : 'Plans are off: everything is free'}
        </h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          {enabled
            ? 'People use Basic for free and pay for Premium to unlock prescription reading and call reminders.'
            : 'Every account can use every feature, including prescription reading and call reminders, without paying. The app hides plans, prices and Premium labels, and no payments can be sent.'}
        </p>
        {!available ? (
          <p className="mt-1 text-xs font-semibold text-warning">
            Needs a database update first: run <span className="font-mono">db/13-plan-offers-and-free-mode.sql</span>.
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby="plans-switch-label"
        disabled={!canEdit || !available}
        onClick={() => onChange(!enabled)}
        title={canEdit ? undefined : 'Only a super administrator can change this.'}
        className={cn(
          'focus-ring relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          enabled ? 'bg-primary' : 'bg-line-strong',
        )}>
        <span className={cn('inline-block size-6 rounded-full bg-white shadow transition-transform', enabled ? 'translate-x-7' : 'translate-x-1')} />
        <span className="sr-only">Plans</span>
      </button>
    </Card>
  );
}

/* ---------- Page ---------- */

/** A blank Premium offer for the "Add" drawer, with the Premium features shown read-only. */
const blankOffer = (plans: Plan[]): Plan => {
  const premium = plans.find((p) => p.code === 'premium');
  return {
    code: '',
    tier: 'premium',
    main: false,
    name: '',
    description: '',
    free: false,
    active: true,
    priceMinor: null,
    currency: premium?.currency ?? 'PKR',
    periodMonths: null,
    features: premium?.features ?? [],
    benefits: [],
    accounts: null,
    accountsUnavailableReason: null,
    paymentRequests: 0,
    deletable: false,
    updatedAt: new Date().toISOString(),
    updatedBy: null,
  };
};

type Confirm = { kind: 'switch'; next: boolean } | { kind: 'hide'; plan: Plan } | { kind: 'delete'; plan: Plan };

/**
 * Plans: Basic and every Premium offer (price, status, subscribers, benefits
 * and what the app includes), a switch that turns plans off so everything is
 * free, and side panels to add and edit offers. Super administrators only for
 * changes; the backend enforces that, checks every value and records every change.
 */
export function PlansPage() {
  const meta = usePageMeta();
  const admin = useCurrentAdmin();
  const toast = useToast();
  const load = useCallback((signal: AbortSignal) => getPlans(signal), []);
  const { state, reload } = useApiResource(load);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const canEdit = admin.role === 'super_admin';
  const plansMode = usePlansMode();

  const run = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast.show(done);
      reload(true);
      // The sidebar and other pages hide or show plan sections to match.
      plansMode.refresh();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'That didn’t work. Please try again.', 'error');
    } finally {
      setConfirm(null);
    }
  };

  const toggleShown = (plan: Plan) =>
    plan.active ? setConfirm({ kind: 'hide', plan }) : run(() => updatePlan(plan.code, { active: true }), `${plan.name} is shown in the app again.`);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...meta} />

      {state.status === 'loading' ? (
        <Card>
          <LoadingState label="Loading plans…" />
        </Card>
      ) : state.status === 'error' ? (
        <Card>
          <ErrorState title="Plans couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <>
          <PlansSwitch
            enabled={state.data.plansEnabled}
            canEdit={canEdit}
            available={state.data.offersAvailable}
            onChange={(next) => setConfirm({ kind: 'switch', next })}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-secondary">
              {state.data.plans.filter((p) => p.tier === 'premium').length} Premium offer
              {state.data.plans.filter((p) => p.tier === 'premium').length === 1 ? '' : 's'}. Every offer unlocks the same Premium features.
            </p>
            {canEdit && state.data.offersAvailable ? (
              <Button
                icon={<Plus />}
                onClick={() => setCreating(true)}
                disabled={state.data.plans.filter((p) => p.tier === 'premium').length >= state.data.maxOffers}
                title={
                  state.data.plans.filter((p) => p.tier === 'premium').length >= state.data.maxOffers
                    ? `At most ${state.data.maxOffers} Premium offers.`
                    : undefined
                }>
                Add Premium offer
              </Button>
            ) : null}
          </div>

          <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2', !state.data.plansEnabled && 'opacity-70')}>
            {state.data.plans.map((p) => (
              <PlanCard
                key={p.code}
                plan={p}
                canEdit={canEdit}
                onEdit={() => setEditing(p)}
                onToggleShown={() => toggleShown(p)}
                onDelete={() => setConfirm({ kind: 'delete', plan: p })}
              />
            ))}
          </div>

          <Card className="grid gap-4 p-5 text-sm text-ink-secondary md:grid-cols-3">
            <p className="flex items-start gap-2">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info" />
              <span>
                <strong className="text-ink">Editing a plan</strong> only affects what happens next. Running Premium subscriptions keep their end dates, and
                recorded payments never change.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info" />
              <span>
                <strong className="text-ink">Hiding or deleting an offer</strong> stops new payments for it. Someone who already has Premium keeps it until it
                ends. An offer people asked to pay for can only be hidden, so its history stays.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info" />
              <span>
                <strong className="text-ink">{canEdit ? 'You can change plans.' : 'Only a super administrator can change plans.'}</strong> The server checks
                this, and every change is recorded in the audit log.
              </span>
            </p>
            {state.data.limitsNote ? (
              <p role="note" className="flex items-start gap-2">
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>
                  <strong className="text-ink">Plan limits aren’t enforced yet.</strong> {state.data.limitsNote}
                </span>
              </p>
            ) : null}
          </Card>

          {editing || creating ? (
            <EditPlanDrawer
              plan={editing ?? blankOffer(state.data.plans)}
              creating={creating}
              options={state.data}
              onClose={() => {
                setEditing(null);
                setCreating(false);
              }}
              onSaved={(saved) => {
                toast.show(creating ? `${saved.name} was added and is shown in the app.` : `The ${saved.name} plan was saved.`);
                setEditing(null);
                setCreating(false);
                reload(true);
              }}
            />
          ) : null}

          <ConfirmDialog
            open={confirm !== null}
            onCancel={() => setConfirm(null)}
            tone={confirm?.kind === 'delete' || (confirm?.kind === 'switch' && !confirm.next) ? 'danger' : 'primary'}
            title={
              confirm?.kind === 'switch'
                ? confirm.next
                  ? 'Turn plans back on?'
                  : 'Turn plans off and make everything free?'
                : confirm?.kind === 'hide'
                  ? `Hide ${confirm.plan.name}?`
                  : confirm?.kind === 'delete'
                    ? `Delete ${confirm.plan.name}?`
                    : ''
            }
            confirmLabel={
              confirm?.kind === 'switch' ? (confirm.next ? 'Turn plans on' : 'Make everything free') : confirm?.kind === 'hide' ? 'Hide offer' : 'Delete offer'
            }
            message={
              confirm?.kind === 'switch'
                ? confirm.next
                  ? 'Basic accounts lose prescription reading and call reminders again, and the app shows plans and prices. People with Premium keep it.'
                  : 'Every account gets every feature for free straight away. The app hides plans, prices and Premium labels, and no payments can be sent. Running subscriptions and payments stay recorded, and you can turn plans back on at any time.'
                : confirm?.kind === 'hide'
                  ? 'It disappears from the app and can’t be bought. Anyone who already paid keeps Premium until it ends. You can show it again later.'
                  : confirm?.kind === 'delete'
                    ? 'Nobody has asked to pay for this offer, so it can be removed for good.'
                    : null
            }
            onConfirm={async () => {
              if (!confirm) return;
              if (confirm.kind === 'switch') {
                await run(() => setPlansEnabled(confirm.next), confirm.next ? 'Plans are on again.' : 'Plans are off. Everything is free for everyone.');
              } else if (confirm.kind === 'hide') {
                await run(() => updatePlan(confirm.plan.code, { active: false }), `${confirm.plan.name} is hidden from the app.`);
              } else {
                await run(() => deletePlan(confirm.plan.code), `${confirm.plan.name} was deleted.`);
              }
            }}
          />
        </>
      )}
    </div>
  );
}

import { useCallback, useState, type FormEvent } from 'react';

import { useToast } from '@/components/feedback';
import { Button, Checkbox, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { getPlans, periodLabel } from '@/features/plans/api';
import { useApiResource } from '@/hooks/use-api-resource';
import { ApiError } from '@/services/api';
import { todayIso } from '@/utils/date-range';
import { formatDate, formatMoney, minorDigits } from '@/utils/format';

import { extendSubscription, PAYMENT_METHOD_LABELS, type PaymentMethod, type Subscription, type UserSubscription } from './api';

const PRESETS = [30, 90, 180, 365] as const;
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;
const DAY_MS = 86_400_000;

export interface ExtendTarget {
  id: string;
  fullName: string;
  email: string;
}

/**
 * Record a checked payment and add days of Premium, or give complimentary
 * days with a reason. The server decides the new end date (added on top
 * while Premium runs, from today when it has ended); the preview here only
 * shows what to expect.
 */
export function ExtendSubscriptionDialog({
  user,
  subscription,
  currency,
  maxDays = 730,
  onClose,
  onSaved,
}: {
  user: ExtendTarget;
  subscription: Subscription | null;
  currency: string;
  maxDays?: number;
  onClose: () => void;
  onSaved: (result: Omit<UserSubscription, 'currency' | 'methods' | 'maxDays'> & { result: 'activated' | 'extended' }) => void;
}) {
  const toast = useToast();
  const loadPlans = useCallback((signal: AbortSignal) => getPlans(signal), []);
  const plans = useApiResource(loadPlans);
  const premium = plans.state.status === 'ready' ? plans.state.data.plans.find((p) => p.code === 'premium') : undefined;
  const digits = minorDigits(currency);

  const [kind, setKind] = useState<'payment' | 'complimentary'>('payment');
  const [preset, setPreset] = useState<string>('30');
  const [customDays, setCustomDays] = useState('');
  const [amount, setAmount] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('jazzcash');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Suggest the Premium price once it has loaded, until the admin types an amount.
  const suggested = premium?.priceMinor != null ? (premium.priceMinor / 10 ** digits).toFixed(digits) : '';
  const amountValue = amountTouched ? amount : suggested;

  const days = preset === 'custom' ? Number(customDays) : Number(preset);
  const validDays = Number.isInteger(days) && days >= 1 && days <= maxDays;
  const running = subscription?.status === 'active';
  const base = running ? Date.parse(subscription!.currentPeriodEnd) : Date.now();
  const previewEnd = validDays ? new Date(base + days * DAY_MS).toISOString() : null;

  const clear = (key: string) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!validDays) next.days = `Enter a whole number of days from 1 to ${maxDays}.`;
    if (kind === 'payment') {
      if (!AMOUNT.test(amountValue.trim()) || Number(amountValue) <= 0) next.amount = 'Enter the amount received, like 499 or 499.50.';
      if (!paidOn) next.paidOn = 'Enter the date the money was received.';
      else if (paidOn > todayIso()) next.paidOn = 'The payment date can’t be in the future.';
      if (!checked) next.checked = 'Confirm you have checked that this payment was received.';
    } else if (note.trim().length < 5) {
      next.note = 'Explain why these days are given without a payment.';
    }
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const result = await extendSubscription(user.id, {
        days,
        payment:
          kind === 'payment'
            ? { amountMinor: Math.round(Number(amountValue) * 10 ** digits), currency, method, reference: reference.trim() || undefined, paidOn }
            : null,
        note: note.trim() || undefined,
      });
      const end = result.subscription ? formatDate(result.subscription.currentPeriodEnd) : '';
      toast.show(`${user.fullName} now has Premium until ${end}.`);
      onSaved(result);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'duplicate_payment') setErrors({ reference: err.message });
      else setFormError(err instanceof ApiError ? err.message : 'This could not be saved.');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      title={running ? 'Add Premium days' : 'Give Premium'}
      description={
        <>
          For <strong className="text-ink">{user.fullName}</strong> ({user.email}). Recorded in the audit log.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="extend-form" loading={busy}>
            {kind === 'payment' ? 'Record payment and add days' : 'Add complimentary days'}
          </Button>
        </>
      }>
      <form id="extend-form" noValidate onSubmit={submit} className="flex flex-col gap-5">
        {formError ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
            {formError}
          </p>
        ) : null}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold text-ink">What happened?</legend>
          {(
            [
              ['payment', 'A payment was received, and I have checked it'],
              ['complimentary', 'Give days without a payment (complimentary)'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-control px-3 py-2.5 text-sm ring-1 ring-line has-checked:bg-mint has-checked:ring-primary/30">
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="size-4 accent-primary" />
              {label}
            </label>
          ))}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Days of Premium to add" required error={errors.days}>
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                value={preset}
                onChange={(e) => {
                  setPreset(e.target.value);
                  clear('days');
                }}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}>
                {PRESETS.map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
                <option value="custom">Another number of days…</option>
              </Select>
            )}
          </Field>
          {preset === 'custom' ? (
            <Field label="Number of days" required error={errors.days ? ' ' : undefined}>
              {({ id, invalid }) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  value={customDays}
                  onChange={(e) => {
                    setCustomDays(e.target.value.replace(/\D/g, '').slice(0, 3));
                    clear('days');
                  }}
                  placeholder={`1 to ${maxDays}`}
                  aria-invalid={invalid || undefined}
                />
              )}
            </Field>
          ) : null}
        </div>

        <p role="status" className="rounded-control bg-surface-sunken px-3 py-2 text-sm text-ink-secondary">
          {previewEnd ? (
            <>
              Premium will run until <strong className="text-ink">{formatDate(previewEnd)}</strong>
              {running ? ` (${days} days added to the current end date, ${formatDate(subscription!.currentPeriodEnd)}).` : ` (starting today).`}
            </>
          ) : (
            'Choose how many days to add.'
          )}
        </p>

        {kind === 'payment' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={`Amount received (${currency})`}
              required
              error={errors.amount}
              hint={premium ? (premium.priceMinor != null ? `Premium price: ${formatMoney(premium.priceMinor, premium.currency)} ${periodLabel(premium.periodMonths)}` : 'The Premium price isn’t set yet.') : undefined}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={amountValue}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setAmountTouched(true);
                    clear('amount');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field label="Payment method" required>
              {({ id }) => (
                <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Transaction reference" error={errors.reference} hint="From the receipt. Stops the same payment being recorded twice.">
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  value={reference}
                  maxLength={80}
                  onChange={(e) => {
                    setReference(e.target.value);
                    clear('reference');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field label="Received on" required error={errors.paidOn}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  type="date"
                  value={paidOn}
                  max={todayIso()}
                  onChange={(e) => {
                    setPaidOn(e.target.value);
                    clear('paidOn');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                />
              )}
            </Field>
          </div>
        ) : null}

        <Field
          label={kind === 'payment' ? 'Note' : 'Reason'}
          required={kind === 'complimentary'}
          error={errors.note}
          hint={kind === 'complimentary' ? 'For example: a pilot study participant, or compensation for a problem.' : 'Optional.'}>
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              value={note}
              maxLength={300}
              onChange={(e) => {
                setNote(e.target.value);
                clear('note');
              }}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className="min-h-16"
            />
          )}
        </Field>

        {kind === 'payment' ? (
          <div>
            <Checkbox
              label="I have checked that this money was received"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
                clear('checked');
              }}
            />
            {errors.checked ? <p className="mt-1 text-sm font-medium text-danger">{errors.checked}</p> : null}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

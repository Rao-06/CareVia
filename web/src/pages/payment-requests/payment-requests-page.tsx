import { useCallback, useState, type FormEvent } from 'react';
import { Check, Copy, ImageOff, Inbox, X, ZoomIn } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, useToast } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { Badge, Button, Card, Checkbox, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import {
  approvePaymentRequest,
  listPaymentRequests,
  rejectPaymentRequest,
  REQUEST_METHOD_LABELS,
  screenshotUrl,
  type PaymentRequest,
  type PaymentRequestList,
  type PaymentRequestStatus,
} from '@/features/payment-requests/api';
import { ReasonDialog } from '@/features/subscriptions/reason-dialog';
import { useApiResource } from '@/hooks/use-api-resource';
import { usePageMeta } from '@/hooks/use-page-meta';
import { ApiError } from '@/services/api';
import { cn } from '@/utils/cn';
import { todayIso } from '@/utils/date-range';
import { formatDate, formatDateTime, formatMoney, minorDigits } from '@/utils/format';

const TABS: { value: PaymentRequestStatus; label: string }[] = [
  { value: 'pending', label: 'Waiting for review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];
const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'danger' } as const;
const STATUS_LABEL = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' } as const;

type Dialog = { kind: 'approve'; request: PaymentRequest } | { kind: 'reject'; request: PaymentRequest } | { kind: 'image'; request: PaymentRequest } | null;

/**
 * Payment requests from the app: the patient paid Carevia by Meezan Bank or
 * Easypaisa and sent the transaction ID with a screenshot. Compare both with
 * the account statement, then approve (records the payment and adds Premium
 * days) or reject with a reason the patient will see.
 */
export function PaymentRequestsPage() {
  const meta = usePageMeta();
  const toast = useToast();
  const [status, setStatus] = useState<PaymentRequestStatus>('pending');
  const [dialog, setDialog] = useState<Dialog>(null);
  const load = useCallback((signal: AbortSignal) => listPaymentRequests(status, signal), [status]);
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === 'ready' ? state.data : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...meta} />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-control bg-surface-sunken p-1">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={status === t.value}
                onClick={() => setStatus(t.value)}
                className={cn(
                  'focus-ring rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
                  status === t.value ? 'bg-surface text-primary shadow-card' : 'text-ink-secondary hover:text-ink',
                )}>
                {t.label}
                {t.value === 'pending' && data ? <span className="ml-1.5 text-xs font-normal text-ink-secondary">{data.pendingCount}</span> : null}
              </button>
            ))}
          </div>
          <p className="text-sm text-ink-secondary">
            Check each transaction ID against your Meezan Bank or Easypaisa statement before approving.
          </p>
        </div>

        {state.status === 'loading' ? (
          <LoadingState label="Loading payment requests…" />
        ) : state.status === 'error' ? (
          <ErrorState title="Payment requests couldn’t load" message={state.error.message} onRetry={() => reload()} />
        ) : data!.requests.length === 0 ? (
          <EmptyState
            icon={<Inbox />}
            title={status === 'pending' ? 'Nothing waiting' : `No ${STATUS_LABEL[status].toLowerCase()} requests`}
            message={status === 'pending' ? 'When a patient sends payment details from the app, they appear here.' : 'Requests appear here once reviewed.'}
          />
        ) : (
          <ul className={cn('grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-3', refreshing && 'opacity-60 transition-opacity')}>
            {data!.requests.map((r) => (
              <RequestCard key={r.id} request={r} onOpen={(kind) => setDialog({ kind, request: r })} />
            ))}
          </ul>
        )}
      </Card>

      {dialog?.kind === 'image' ? (
        <Modal open size="lg" onClose={() => setDialog(null)} title={`Receipt from ${dialog.request.user.fullName}`} description={`Transaction ID ${dialog.request.transactionId}`}>
          <Screenshot request={dialog.request} className="max-h-[70vh] w-full object-contain" />
        </Modal>
      ) : null}

      {dialog?.kind === 'approve' && data ? (
        <ApproveDialog
          request={dialog.request}
          list={data}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      ) : null}

      {dialog?.kind === 'reject' ? (
        <ReasonDialog
          title="Reject this payment"
          message={
            <>
              <strong className="text-ink">{dialog.request.user.fullName}</strong> will see your reason in the app, and can send the details again.
            </>
          }
          reasonLabel="Reason for the patient"
          confirmLabel="Reject payment"
          onClose={() => setDialog(null)}
          onConfirm={async (reason) => {
            await rejectPaymentRequest(dialog.request.id, reason);
            toast.show(`Rejected. ${dialog.request.user.fullName} will see your reason.`);
            setDialog(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function Screenshot({ request, className }: { request: PaymentRequest; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={cn('grid place-items-center gap-1 bg-surface-sunken p-6 text-center text-sm text-ink-secondary', className)}>
        <ImageOff className="size-6" aria-hidden="true" />
        The screenshot couldn’t be shown.
      </div>
    );
  }
  return (
    <img
      src={screenshotUrl(request.id)}
      alt={`Payment receipt sent by ${request.user.fullName}`}
      className={cn('bg-surface-sunken', className)}
      onError={() => setFailed(true)}
    />
  );
}

function RequestCard({ request: r, onOpen }: { request: PaymentRequest; onOpen: (kind: 'approve' | 'reject' | 'image') => void }) {
  const toast = useToast();
  return (
    <li className="flex flex-col overflow-hidden rounded-card bg-surface ring-1 ring-line">
      <button
        type="button"
        onClick={() => onOpen('image')}
        className="focus-ring group relative block h-44 w-full overflow-hidden"
        aria-label={`Open the receipt from ${r.user.fullName}`}>
        <Screenshot request={r} className="h-44 w-full object-cover object-top" />
        <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-lg bg-surface/90 px-2 py-1 text-xs font-semibold text-primary shadow-card group-hover:bg-surface">
          <ZoomIn className="size-3.5" aria-hidden="true" /> View full size
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{r.user.fullName}</p>
            <p className="truncate text-sm text-ink-secondary">{r.user.email}</p>
          </div>
          <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          {r.plan ? (
            <>
              <dt className="text-ink-secondary">Plan</dt>
              <dd className="font-medium text-ink">{r.plan.name}</dd>
            </>
          ) : null}
          <dt className="text-ink-secondary">Paid by</dt>
          <dd className="font-medium text-ink">{REQUEST_METHOD_LABELS[r.method]}</dd>
          <dt className="text-ink-secondary">Transaction ID</dt>
          <dd className="flex min-w-0 items-center gap-1.5">
            <code className="truncate rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[13px] text-ink">{r.transactionId}</code>
            <button
              type="button"
              className="focus-ring rounded p-1 text-ink-muted hover:bg-mint hover:text-primary"
              aria-label="Copy the transaction ID"
              onClick={() => {
                navigator.clipboard
                  .writeText(r.transactionId)
                  .then(() => toast.show('Transaction ID copied.'))
                  .catch(() => undefined);
              }}>
              <Copy className="size-3.5" aria-hidden="true" />
            </button>
          </dd>
          <dt className="text-ink-secondary">Sent</dt>
          <dd className="text-ink">{formatDateTime(r.submittedAt)}</dd>
          {r.reviewedAt ? (
            <>
              <dt className="text-ink-secondary">Reviewed</dt>
              <dd className="text-ink">
                {formatDate(r.reviewedAt)} by {r.reviewedBy}
              </dd>
            </>
          ) : null}
          {r.note ? (
            <>
              <dt className="text-ink-secondary">{r.status === 'rejected' ? 'Reason' : 'Note'}</dt>
              <dd className="text-ink">{r.note}</dd>
            </>
          ) : null}
        </dl>
        {r.status === 'pending' ? (
          <div className="mt-auto flex gap-2 pt-1">
            <Button size="sm" icon={<Check />} onClick={() => onOpen('approve')} className="flex-1">
              Approve
            </Button>
            <Button size="sm" variant="secondary" icon={<X />} onClick={() => onOpen('reject')} className="flex-1">
              Reject
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

const DAY_PRESETS = [30, 90, 180, 365];
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

function ApproveDialog({ request, list, onClose, onDone }: { request: PaymentRequest; list: PaymentRequestList; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  // Suggested from the offer the patient chose; older requests use the main Premium plan.
  const offer = request.plan;
  const currency = offer?.currency ?? list.premium.currency;
  const priceMinor = offer?.priceMinor ?? list.premium.priceMinor;
  const periodDays = offer?.periodDays ?? list.premium.periodDays;
  const digits = minorDigits(currency);
  const presets = DAY_PRESETS.includes(periodDays) ? DAY_PRESETS : [periodDays, ...DAY_PRESETS].sort((a, b) => a - b);
  const [days, setDays] = useState(String(periodDays));
  const [amount, setAmount] = useState(priceMinor != null ? (priceMinor / 10 ** digits).toFixed(digits) : '');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!AMOUNT.test(amount.trim()) || Number(amount) <= 0) next.amount = 'Enter the amount received, like 499 or 499.50.';
    if (!paidOn) next.paidOn = 'Enter the date the money was received.';
    else if (paidOn > todayIso()) next.paidOn = 'The payment date can’t be in the future.';
    if (!checked) next.checked = 'Confirm that this money reached the account.';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const result = await approvePaymentRequest(request.id, {
        days: Number(days),
        amountMinor: Math.round(Number(amount) * 10 ** digits),
        paidOn,
        note: note.trim() || undefined,
      });
      const end = result.subscription.subscription ? formatDate(result.subscription.subscription.currentPeriodEnd) : '';
      toast.show(`${request.user.fullName} now has Premium until ${end}.`);
      onDone();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'This could not be saved.');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      busy={busy}
      title="Approve payment and give Premium"
      description={
        <>
          For <strong className="text-ink">{request.user.fullName}</strong> ({request.user.email})
          {offer ? (
            <>
              , who chose <strong className="text-ink">{offer.name}</strong>
            </>
          ) : null}
          . The payment is recorded with transaction ID{' '}
          <code className="font-mono text-ink">{request.transactionId}</code> and saved in the audit log.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="approve-form" loading={busy}>
            Approve and add {days} days
          </Button>
        </>
      }>
      <form id="approve-form" noValidate onSubmit={submit} className="grid gap-5 md:grid-cols-[minmax(0,14rem)_1fr]">
        <Screenshot request={request} className="max-h-80 w-full rounded-control object-contain ring-1 ring-line" />
        <div className="flex flex-col gap-4">
          {formError ? (
            <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
              {formError}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Days of Premium" required>
              {({ id }) => (
                <Select id={id} value={days} onChange={(e) => setDays(e.target.value)}>
                  {presets.map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label={`Amount received (${currency})`}
              required
              error={errors.amount}
              hint={priceMinor != null ? `Premium price: ${formatMoney(priceMinor, currency)}` : 'The Premium price isn’t set yet.'}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field label="Date received" required error={errors.paidOn}>
              {({ id, invalid }) => (
                <Input id={id} type="date" max={todayIso()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} aria-invalid={invalid || undefined} />
              )}
            </Field>
          </div>
          <Field label="Note (optional)">
            {({ id }) => <Textarea id={id} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <Checkbox
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            label={`I found transaction ${request.transactionId} in the ${REQUEST_METHOD_LABELS[request.method]} statement, and the amount matches.`}
          />
          {errors.checked ? (
            <p role="alert" className="-mt-2 text-sm font-medium text-danger">
              {errors.checked}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

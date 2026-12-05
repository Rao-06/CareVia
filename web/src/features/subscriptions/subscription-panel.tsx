import { useCallback, useState, type ReactNode } from 'react';
import { Ban, CalendarPlus, History, Receipt } from 'lucide-react';

import { ErrorState, LoadingState, useToast } from '@/components/feedback';
import { Button, Card, CardBody, CardHeader, PlanBadge, SubscriptionStatusBadge, type AccountStatus } from '@/components/ui';
import { useCurrentAdmin } from '@/features/auth/admin-session';
import { useApiResource } from '@/hooks/use-api-resource';
import { formatDate, formatDateTime, formatMoney } from '@/utils/format';

import { cancelSubscription, getUserSubscription, PAYMENT_METHOD_LABELS, voidPayment, type HistoryEntry, type Payment } from './api';
import { DaysLeft, PaymentStatusBadge } from './badges';
import { ExtendSubscriptionDialog } from './extend-dialog';
import { ReasonDialog } from './reason-dialog';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 border-b border-line py-2.5 last:border-b-0">
      <dt className="text-sm text-ink-secondary">{label}</dt>
      <dd className="min-w-0 text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}

function historyText(h: HistoryEntry): string {
  if (h.action === 'cancelled') return 'Premium cancelled';
  const what = h.action === 'activated' ? 'Premium started' : 'Premium extended';
  const how = h.complimentary ? 'complimentary' : 'paid';
  return `${what}: ${h.days} days, ${how}`;
}

/**
 * The user's Premium subscription (Module 9): state, actions, payments and
 * history. Used on the user details page.
 */
export function SubscriptionPanel({
  user,
  onChanged,
}: {
  user: { id: string; fullName: string; email: string; status: AccountStatus };
  onChanged?: () => void;
}) {
  const admin = useCurrentAdmin();
  const toast = useToast();
  const load = useCallback((signal: AbortSignal) => getUserSubscription(user.id, signal), [user.id]);
  const { state, reload } = useApiResource(load);
  const [dialog, setDialog] = useState<{ kind: 'extend' } | { kind: 'cancel' } | { kind: 'void'; payment: Payment } | null>(null);
  const close = () => setDialog(null);
  const changed = () => {
    close();
    reload(true);
    onChanged?.();
  };

  if (state.status === 'loading') {
    return (
      <Card>
        <CardHeader title="Subscription" />
        <LoadingState label="Loading the subscription…" />
      </Card>
    );
  }
  if (state.status === 'error') {
    return (
      <Card>
        <CardHeader title="Subscription" />
        <ErrorState title="The subscription couldn’t load" message={state.error.message} onRetry={() => reload()} />
      </Card>
    );
  }

  const { subscription: sub, payments, history, currency, maxDays } = state.data;
  const premium = sub?.status === 'active';
  const deleted = user.status === 'deleted';

  return (
    <Card>
      <CardHeader
        title="Subscription"
        action={
          deleted ? null : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<CalendarPlus />} onClick={() => setDialog({ kind: 'extend' })}>
                {premium ? 'Add days' : 'Give Premium'}
              </Button>
              {premium ? (
                <Button size="sm" variant="secondary" icon={<Ban />} onClick={() => setDialog({ kind: 'cancel' })}>
                  Cancel Premium
                </Button>
              ) : null}
            </div>
          )
        }
      />
      <CardBody className="flex flex-col gap-5 pt-2">
        <dl>
          <Row label="Plan">
            <PlanBadge plan={premium ? 'premium' : 'basic'} />
          </Row>
          <Row label="Subscription">
            <SubscriptionStatusBadge status={sub ? sub.status : 'none'} />
          </Row>
          {sub ? (
            <>
              <Row label="First started">{formatDate(sub.startedAt)}</Row>
              <Row label={premium ? 'Ends' : 'Ended'}>
                <span className="flex flex-wrap items-center gap-2">
                  {formatDateTime(sub.currentPeriodEnd)}
                  {premium ? <DaysLeft days={sub.daysLeft} /> : null}
                </span>
              </Row>
            </>
          ) : null}
        </dl>
        {!sub ? (
          <p className="text-xs text-ink-secondary">
            On the free Basic plan. When this user pays for Premium, check the payment, then use “Give Premium” to record it and add days.
          </p>
        ) : null}

        <section aria-label="Payments">
          <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-ink-secondary uppercase">
            <Receipt aria-hidden="true" className="size-3.5" /> Payments ({payments.length})
          </h3>
          {payments.length ? (
            <div className="relative mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Payments by this user</caption>
                <thead className="text-xs text-ink-secondary">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-semibold">Received</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Amount</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Method</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Days</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                    <th scope="col" className="py-2 font-semibold"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-line align-top last:border-b-0">
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDate(p.paidOn)}</td>
                      <td className={`py-2 pr-3 font-semibold whitespace-nowrap ${p.status === 'voided' ? 'text-ink-muted line-through' : ''}`}>{formatMoney(p.amountMinor, p.currency)}</td>
                      <td className="py-2 pr-3">
                        {PAYMENT_METHOD_LABELS[p.method]}
                        {p.reference ? <span className="block font-mono text-xs text-ink-secondary">{p.reference}</span> : null}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{p.days ? `${p.days} (${p.kind === 'new' ? 'new' : 'renewal'})` : '—'}</td>
                      <td className="py-2 pr-3">
                        <PaymentStatusBadge status={p.status} />
                        <span className="mt-0.5 block text-xs text-ink-secondary">
                          {p.status === 'voided' ? `By ${p.voidedBy}: ${p.voidReason}` : `Checked by ${p.verifiedBy}`}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        {p.status === 'verified' && admin.role === 'super_admin' ? (
                          <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'void', payment: p })} aria-label={`Void the payment of ${formatMoney(p.amountMinor, p.currency)} received ${formatDate(p.paidOn)}`}>
                            Void
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">No payments recorded.</p>
          )}
        </section>

        {history.length ? (
          <details>
            <summary className="focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded text-sm font-semibold text-primary select-none">
              <History aria-hidden="true" className="size-4" /> Subscription history ({history.length})
            </summary>
            <ol className="mt-2 flex flex-col gap-2 border-l border-line pl-3">
              {history.map((h) => (
                <li key={h.id} className="text-xs">
                  <p className="font-semibold text-ink">{historyText(h)}</p>
                  <p className="text-ink-secondary">
                    {formatDateTime(h.at)} by {h.admin}
                    {h.periodEndAfter ? ` · ends ${formatDate(h.periodEndAfter)}` : ''}
                  </p>
                  {h.note ? <p className="text-ink-secondary">“{h.note}”</p> : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </CardBody>

      {dialog?.kind === 'extend' ? (
        <ExtendSubscriptionDialog user={user} subscription={sub} currency={currency} maxDays={maxDays} onClose={close} onSaved={changed} />
      ) : null}
      {dialog?.kind === 'cancel' ? (
        <ReasonDialog
          title="Cancel Premium now?"
          message={
            <>
              <strong className="text-ink">{user.fullName}</strong> goes back to Basic straight away. The days left are not refunded here, and the
              payments stay on record.
            </>
          }
          confirmLabel="Cancel Premium"
          onClose={close}
          onConfirm={async (reason) => {
            await cancelSubscription(user.id, reason);
            toast.show(`${user.fullName}’s Premium was cancelled.`);
            changed();
          }}
        />
      ) : null}
      {dialog?.kind === 'void' ? (
        <ReasonDialog
          title="Void this payment?"
          message={
            <>
              The payment of <strong className="text-ink">{formatMoney(dialog.payment.amountMinor, dialog.payment.currency)}</strong> received{' '}
              {formatDate(dialog.payment.paidOn)} stays on record but no longer counts as revenue. It doesn’t change the subscription: cancel
              Premium separately if the days shouldn’t stand.
            </>
          }
          confirmLabel="Void payment"
          onClose={close}
          onConfirm={async (reason) => {
            await voidPayment(dialog.payment.id, reason);
            toast.show('The payment was voided.');
            changed();
          }}
        />
      ) : null}
    </Card>
  );
}

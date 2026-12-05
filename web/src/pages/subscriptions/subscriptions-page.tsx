import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Ban, CalendarPlus, CreditCard, Eye, Search, X } from 'lucide-react';

import { EmptyState, ErrorState, useToast } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { DataTable, Pagination, PAGE_SIZES, type Column, type SortState } from '@/components/tables';
import { preferredPageSize } from '@/features/preferences/preferences';
import { AccountStatusBadge, ActionMenu, Avatar, Button, Card, Input, Modal, SubscriptionStatusBadge } from '@/components/ui';
import {
  cancelSubscription,
  getUserSubscription,
  listSubscriptions,
  type EffectiveSubscriptionStatus,
  type Subscription,
  type SubscriptionListItem,
  type SubscriptionListQuery,
  type SubscriptionSortKey,
} from '@/features/subscriptions/api';
import { DaysLeft } from '@/features/subscriptions/badges';
import { ExtendSubscriptionDialog, type ExtendTarget } from '@/features/subscriptions/extend-dialog';
import { ReasonDialog } from '@/features/subscriptions/reason-dialog';
import { listUsers, type UserListItem } from '@/features/users/api';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { ApiError } from '@/services/api';
import { cn } from '@/utils/cn';
import { formatDate, formatMoney } from '@/utils/format';

const SORTS: SubscriptionSortKey[] = ['endsAt', 'startedAt', 'name', 'lastPayment'];
const STATUSES: EffectiveSubscriptionStatus[] = ['active', 'expired', 'cancelled'];
const TAB_LABELS: Record<EffectiveSubscriptionStatus, string> = { active: 'Active', expired: 'Expired', cancelled: 'Cancelled' };

function readQuery(params: URLSearchParams): SubscriptionListQuery {
  const status = params.get('status');
  const sort = params.get('sort');
  const page = Number(params.get('page'));
  const pageSize = Number(params.get('pageSize'));
  return {
    status: STATUSES.includes(status as EffectiveSubscriptionStatus) ? (status as EffectiveSubscriptionStatus) : undefined,
    search: params.get('search')?.trim().slice(0, 120) || undefined,
    sort: SORTS.includes(sort as SubscriptionSortKey) ? (sort as SubscriptionSortKey) : 'endsAt',
    dir: params.get('dir') === 'desc' ? 'desc' : 'asc',
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : preferredPageSize(),
  };
}

type Dialog =
  | { kind: 'pick' }
  | { kind: 'extend'; user: ExtendTarget; subscription: Subscription | null; currency: string; maxDays: number }
  | { kind: 'cancel'; item: SubscriptionListItem }
  | null;

/**
 * Subscriptions (Module 9): everyone who has had Premium, with when it ends
 * and what they paid. Payments are made outside the app; an administrator
 * checks each one and records it here, adding days of Premium.
 */
export function SubscriptionsPage() {
  const meta = usePageMeta();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => readQuery(params), [params]);
  const load = useCallback((signal: AbortSignal) => listSubscriptions(query, signal), [query]);
  const { state, reload, refreshing } = useApiResource(load);
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);

  const update = useCallback(
    (changes: Record<string, string | undefined>) =>
      setParams(
        (p) => {
          for (const [k, v] of Object.entries(changes)) {
            if (v) p.set(k, v);
            else p.delete(k);
          }
          if (!('page' in changes)) p.delete('page');
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );

  const [searchText, setSearchText] = useState(query.search ?? '');
  useEffect(() => setSearchText(query.search ?? ''), [query.search]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (searchText.trim() !== (query.search ?? '')) update({ search: searchText.trim() || undefined });
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query.search, update]);

  const data = state.status === 'ready' ? state.data : null;
  const currency = data?.currency ?? 'PKR';

  /** Opens "add days" for a user, with their current subscription from the server. */
  async function openExtend(user: ExtendTarget) {
    try {
      const s = await getUserSubscription(user.id);
      setDialog({ kind: 'extend', user, subscription: s.subscription, currency: s.currency, maxDays: s.maxDays });
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : 'This user could not be loaded.', 'error');
    }
  }

  const columns: Column<SubscriptionListItem, SubscriptionSortKey | 'status' | 'paid' | 'actions'>[] = [
    {
      key: 'name',
      header: 'User',
      sortable: true,
      cell: (s) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={s.user.fullName} size="sm" />
          <span className="min-w-0">
            <span className="flex items-center gap-2 truncate font-semibold">
              {s.user.fullName}
              {s.user.status !== 'active' ? <AccountStatusBadge status={s.user.status} /> : null}
            </span>
            <span className="block truncate text-xs text-ink-secondary">{s.user.email}</span>
          </span>
        </span>
      ),
    },
    { key: 'status', header: 'Status', cell: (s) => <SubscriptionStatusBadge status={s.status} /> },
    { key: 'startedAt', header: 'Started', sortable: true, className: 'hidden lg:table-cell whitespace-nowrap', cell: (s) => formatDate(s.startedAt) },
    {
      key: 'endsAt',
      header: 'Ends',
      sortable: true,
      className: 'whitespace-nowrap',
      cell: (s) => (
        <span className="flex flex-col items-start gap-0.5">
          {formatDate(s.currentPeriodEnd)}
          {s.status === 'active' ? <DaysLeft days={s.daysLeft} /> : null}
        </span>
      ),
    },
    {
      key: 'lastPayment',
      header: 'Last payment',
      sortable: true,
      className: 'hidden md:table-cell whitespace-nowrap',
      cell: (s) => (s.lastPaidOn ? formatDate(s.lastPaidOn) : <span className="text-ink-muted">None</span>),
    },
    {
      key: 'paid',
      header: 'Total paid',
      align: 'right',
      className: 'hidden md:table-cell whitespace-nowrap',
      cell: (s) => (
        <span>
          <span className="font-semibold">{formatMoney(s.paidTotalMinor, currency)}</span>
          <span className="block text-xs text-ink-secondary">
            {s.payments} payment{s.payments === 1 ? '' : 's'}
          </span>
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      className: 'w-16',
      cell: (s) => (
        <ActionMenu
          label={`Actions for ${s.user.fullName}`}
          items={[
            { label: 'View user', icon: <Eye />, onSelect: () => navigate(`/users/${s.user.id}`) },
            ...(s.user.status !== 'deleted'
              ? [{ label: s.status === 'active' ? 'Add days' : 'Give Premium again', icon: <CalendarPlus />, onSelect: () => void openExtend(s.user) }]
              : []),
            ...(s.status === 'active' ? [{ label: 'Cancel Premium', icon: <Ban />, tone: 'danger' as const, onSelect: () => setDialog({ kind: 'cancel', item: s }) }] : []),
          ]}
        />
      ),
    },
  ];

  const allCount = data ? data.counts.active + data.counts.expired + data.counts.cancelled : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        {...meta}
        actions={
          <Button icon={<CreditCard />} onClick={() => setDialog({ kind: 'pick' })}>
            Record a payment
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-control bg-surface-sunken p-1">
            {([undefined, ...STATUSES] as (EffectiveSubscriptionStatus | undefined)[]).map((st) => {
              const selected = query.status === st;
              const count = st ? data?.counts[st] : allCount;
              return (
                <button
                  key={st ?? 'all'}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update({ status: st })}
                  className={cn(
                    'focus-ring rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
                    selected ? 'bg-surface text-primary shadow-card' : 'text-ink-secondary hover:text-ink',
                  )}>
                  {st ? TAB_LABELS[st] : 'All'}
                  {count != null ? <span className="ml-1.5 text-xs font-normal text-ink-secondary">{count}</span> : null}
                </button>
              );
            })}
          </div>
          <label className="min-w-56 flex-1">
            <span className="sr-only">Filter subscriptions by name or email</span>
            <Input type="search" leadingIcon={<Search />} placeholder="Search by name or email" value={searchText} maxLength={120} onChange={(e) => setSearchText(e.target.value)} />
          </label>
          {query.search || query.status ? (
            <Button
              variant="ghost"
              icon={<X />}
              onClick={() => {
                setSearchText('');
                update({ search: undefined, status: undefined });
              }}>
              Clear filters
            </Button>
          ) : null}
        </div>

        {state.status === 'error' ? (
          <ErrorState title="Subscriptions couldn’t load" message={state.error.message} onRetry={() => reload()} />
        ) : (
          <div className={refreshing && data ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <DataTable
              caption={meta.title}
              columns={columns}
              rows={data?.items ?? []}
              getRowId={(s) => s.user.id}
              loading={state.status === 'loading'}
              sort={{ key: query.sort, direction: query.dir } as SortState<SubscriptionSortKey>}
              onSortChange={(s) => update({ sort: s.key, dir: s.direction })}
              onRowClick={(s) => navigate(`/users/${s.user.id}`)}
              empty={
                query.search || query.status ? (
                  <EmptyState title="No subscriptions match" message="Try a different search or status." />
                ) : (
                  <EmptyState
                    title="No subscriptions yet"
                    message="When a user pays for Premium, check the payment, then record it with “Record a payment”."
                    icon={<CreditCard />}
                  />
                )
              }
            />
            {data && data.total > 0 ? (
              <Pagination
                page={query.page}
                pageSize={query.pageSize}
                total={data.total}
                disabled={refreshing}
                onPageChange={(page) => update({ page: String(page) })}
                onPageSizeChange={(size) => update({ pageSize: String(size) })}
              />
            ) : null}
          </div>
        )}
      </Card>

      {dialog?.kind === 'pick' ? (
        <PickUserDialog
          onClose={close}
          onPick={(u) => {
            close();
            void openExtend(u);
          }}
        />
      ) : null}
      {dialog?.kind === 'extend' ? (
        <ExtendSubscriptionDialog
          user={dialog.user}
          subscription={dialog.subscription}
          currency={dialog.currency}
          maxDays={dialog.maxDays}
          onClose={close}
          onSaved={() => {
            close();
            reload(true);
          }}
        />
      ) : null}
      {dialog?.kind === 'cancel' ? (
        <ReasonDialog
          title="Cancel Premium now?"
          message={
            <>
              <strong className="text-ink">{dialog.item.user.fullName}</strong> goes back to Basic straight away. Payments stay on record.
            </>
          }
          confirmLabel="Cancel Premium"
          onClose={close}
          onConfirm={async (reason) => {
            await cancelSubscription(dialog.item.user.id, reason);
            toast.show(`${dialog.item.user.fullName}’s Premium was cancelled.`);
            close();
            reload(true);
          }}
        />
      ) : null}
    </div>
  );
}

/** Find the user who paid, by name or email. */
function PickUserDialog({ onClose, onPick }: { onClose: () => void; onPick: (u: ExtendTarget) => void }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback(
    (signal: AbortSignal) =>
      search.length >= 2
        ? listUsers({ search, status: 'active', tz, sort: 'name', dir: 'asc', page: 1, pageSize: 10 }, signal)
        : Promise.resolve({ items: [] as UserListItem[], total: 0, page: 1, pageSize: 10 }),
    [search, tz],
  );
  const { state } = useApiResource(load);

  return (
    <Modal open onClose={onClose} title="Who paid?" description="Find the user by name or email. Only active accounts are listed.">
      <div className="flex flex-col gap-3">
        <label>
          <span className="sr-only">Find a user by name or email</span>
          <Input type="search" leadingIcon={<Search />} placeholder="Name or email" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        {search.length < 2 ? (
          <p className="text-sm text-ink-secondary">Type at least 2 characters.</p>
        ) : state.status === 'loading' ? (
          <p className="text-sm text-ink-secondary">Searching…</p>
        ) : state.status === 'error' ? (
          <p role="alert" className="text-sm text-danger">{state.error.message}</p>
        ) : state.data.items.length === 0 ? (
          <p className="text-sm text-ink-secondary">No active account matches “{search}”.</p>
        ) : (
          <ul className="flex flex-col" aria-label="Matching users">
            {state.data.items.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => onPick(u)}
                  className="focus-ring flex w-full items-center gap-3 rounded-control px-2 py-2 text-left hover:bg-mint">
                  <Avatar name={u.fullName} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{u.fullName}</span>
                    <span className="block truncate text-xs text-ink-secondary">{u.email}</span>
                  </span>
                  <span className="text-xs font-semibold text-primary">{u.plan === 'premium' ? 'Premium' : 'Basic'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

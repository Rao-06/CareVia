import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Search, UsersRound, X } from 'lucide-react';

import { ErrorState, EmptyState } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { DataTable, Pagination, PAGE_SIZES, type Column, type SortState } from '@/components/tables';
import { preferredPageSize } from '@/features/preferences/preferences';
import {
  AccountStatusBadge,
  ActionMenu,
  Avatar,
  Button,
  Card,
  Input,
  PlanBadge,
  Select,
  SubscriptionStatusBadge,
  type AccountStatus,
  type PlanName,
} from '@/components/ui';
import { getUser, listUsers, type UserListItem, type UserListQuery, type UserSortKey } from '@/features/users/api';
import { useUserActions } from '@/features/users/use-user-actions';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { isIsoDate } from '@/utils/date-range';
import { formatDate, formatDateTime, formatRelative } from '@/utils/format';
import { usePlansMode } from '@/features/plans/plans-mode';

const SORT_KEYS: UserSortKey[] = ['name', 'email', 'registeredAt', 'lastLoginAt', 'status'];
const STATUSES: AccountStatus[] = ['active', 'deactivated', 'deleted'];

/** Reads the list state from the address, ignoring anything invalid. */
function readQuery(params: URLSearchParams, fixedPlan: PlanName | undefined, tz: string): UserListQuery {
  const pick = <T extends string>(value: string | null, allowed: readonly T[]) => (value && allowed.includes(value as T) ? (value as T) : undefined);
  const date = (v: string | null) => (v && isIsoDate(v) ? v : undefined);
  const page = Number(params.get('page'));
  const pageSize = Number(params.get('pageSize'));
  return {
    search: params.get('search')?.trim().slice(0, 120) || undefined,
    plan: fixedPlan ?? pick(params.get('plan'), ['basic', 'premium'] as const),
    status: pick(params.get('status'), STATUSES),
    registeredFrom: date(params.get('registeredFrom')),
    registeredTo: date(params.get('registeredTo')),
    tz,
    sort: pick(params.get('sort'), SORT_KEYS) ?? 'registeredAt',
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : preferredPageSize(),
  };
}

/**
 * All users, Basic users and Premium users (Module 6). One page: the Basic
 * and Premium entries fix the plan filter. Search, filters, sorting and
 * paging all run on the backend and are kept in the address.
 */
export function UsersPage({ fixedPlan }: { fixedPlan?: PlanName }) {
  const meta = usePageMeta();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tz = useMemo(browserTimeZone, []);
  const query = useMemo(() => readQuery(params, fixedPlan, tz), [params, fixedPlan, tz]);
  const load = useCallback((signal: AbortSignal) => listUsers(query, signal), [query]);
  const { state, reload, refreshing } = useApiResource(load);
  const actions = useUserActions(() => reload(true), (id) => getUser(id));

  /** Changes some list settings; anything but paging goes back to page 1. */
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

  // Search box: typed text is sent 300 ms after the last keystroke.
  const [searchText, setSearchText] = useState(query.search ?? '');
  useEffect(() => setSearchText(query.search ?? ''), [query.search]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (searchText.trim() !== (query.search ?? '')) update({ search: searchText.trim() || undefined });
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query.search, update]);

  const filtered = Boolean(query.search || query.status || query.registeredFrom || query.registeredTo || (!fixedPlan && query.plan));
  const clearFilters = () => {
    setSearchText('');
    update({ search: undefined, status: undefined, plan: undefined, registeredFrom: undefined, registeredTo: undefined });
  };

  // Plans off: the plan and subscription columns and the plan filter are hidden.
  const { plansEnabled } = usePlansMode();
  const allColumns: Column<UserListItem, UserSortKey | 'id' | 'plan' | 'subscription' | 'actions'>[] = [
    {
      key: 'name',
      header: 'User',
      sortable: true,
      cell: (u) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={u.fullName} size="sm" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{u.fullName}</span>
            <span className="block truncate text-xs text-ink-secondary">{u.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'id',
      header: 'User ID',
      className: 'hidden 2xl:table-cell',
      cell: (u) => (
        <span title={u.id} className="font-mono text-xs text-ink-secondary">
          {u.id.slice(0, 8)}
        </span>
      ),
    },
    { key: 'registeredAt', header: 'Registered', sortable: true, className: 'whitespace-nowrap', cell: (u) => formatDate(u.registeredAt) },
    { key: 'plan', header: 'Plan', cell: (u) => <PlanBadge plan={u.plan} /> },
    { key: 'status', header: 'Account', sortable: true, cell: (u) => <AccountStatusBadge status={u.status} /> },
    { key: 'subscription', header: 'Subscription', className: 'hidden lg:table-cell', cell: (u) => <SubscriptionStatusBadge status={u.subscriptionStatus} /> },
    {
      key: 'lastLoginAt',
      header: 'Last sign-in',
      sortable: true,
      className: 'hidden md:table-cell whitespace-nowrap',
      cell: (u) => (u.lastLoginAt ? <span title={formatDateTime(u.lastLoginAt)}>{formatRelative(u.lastLoginAt)}</span> : <span className="text-ink-muted">Never</span>),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      className: 'w-16',
      cell: (u) => <ActionMenu label={`Actions for ${u.fullName}`} items={actions.menuItems(u, () => navigate(`/users/${u.id}`))} />,
    },
  ];
  const columns = plansEnabled ? allColumns : allColumns.filter((c) => c.key !== 'plan' && c.key !== 'subscription');

  const data = state.status === 'ready' ? state.data : null;

  // A page past the end (e.g. after the last row on it was deleted): go to the last page.
  useEffect(() => {
    if (data && data.items.length === 0 && data.total > 0 && query.page > 1) {
      update({ page: String(Math.ceil(data.total / query.pageSize)) });
    }
  }, [data, query.page, query.pageSize, update]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...meta} />

      <Card>
        {/* Filters */}
        <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <label className="min-w-56 flex-1">
            <span className="sr-only">Filter this list by name or email</span>
            <Input
              type="search"
              leadingIcon={<Search />}
              placeholder="Search by name or email"
              value={searchText}
              maxLength={120}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </label>
          {!fixedPlan && plansEnabled ? (
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
              Plan
              <Select value={query.plan ?? ''} onChange={(e) => update({ plan: e.target.value || undefined })} className="w-36">
                <option value="">All plans</option>
                <option value="basic">Basic</option>
                <option value="premium">Premium</option>
              </Select>
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Account
            <Select value={query.status ?? ''} onChange={(e) => update({ status: e.target.value || undefined })} className="w-44">
              <option value="">Active and deactivated</option>
              <option value="active">Active</option>
              <option value="deactivated">Deactivated</option>
              <option value="deleted">Deleted</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Registered from
            <input
              type="date"
              value={query.registeredFrom ?? ''}
              max={query.registeredTo}
              onChange={(e) => update({ registeredFrom: e.target.value || undefined })}
              className="focus-ring h-11 rounded-control bg-surface px-2 text-sm font-normal text-ink ring-1 ring-line-strong"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            to
            <input
              type="date"
              value={query.registeredTo ?? ''}
              min={query.registeredFrom}
              onChange={(e) => update({ registeredTo: e.target.value || undefined })}
              className="focus-ring h-11 rounded-control bg-surface px-2 text-sm font-normal text-ink ring-1 ring-line-strong"
            />
          </label>
          {filtered ? (
            <Button variant="ghost" icon={<X />} onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>

        {state.status === 'error' ? (
          <ErrorState title="Users couldn’t load" message={state.error.message} onRetry={() => reload()} />
        ) : (
          <div className={refreshing && data ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <DataTable
              caption={meta.title}
              columns={columns}
              rows={data?.items ?? []}
              getRowId={(u) => u.id}
              loading={state.status === 'loading'}
              sort={{ key: query.sort, direction: query.dir } as SortState<UserSortKey>}
              onSortChange={(s) => update({ sort: s.key, dir: s.direction })}
              onRowClick={(u) => navigate(`/users/${u.id}`)}
              empty={
                filtered ? (
                  <EmptyState
                    title="No users match these filters"
                    message="Try a different search, or clear the filters."
                    action={
                      <Button variant="secondary" size="sm" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    title={fixedPlan === 'premium' ? 'No Premium users' : 'No users yet'}
                    message={fixedPlan === 'premium' ? 'Nobody has Premium running right now. Record a payment on the Subscriptions page to give it.' : 'Accounts appear here when people register in the Carevia app.'}
                    icon={<UsersRound />}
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

      {actions.dialogs}
    </div>
  );
}

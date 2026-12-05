import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Ban, CalendarPlus, Gift, Info, Receipt, RefreshCw, Search, ShoppingCart, Wallet } from 'lucide-react';

import { ChartCard } from '@/components/charts/chart-card';
import { bucketLabel, TimeSeriesChart, type TimePoint } from '@/components/charts/time-series-chart';
import { EmptyState, ErrorState, useToast } from '@/components/feedback';
import { DateRangeFilter } from '@/components/filters/date-range-filter';
import { PageHeader } from '@/components/header/page-header';
import { DataTable, Pagination, type Column, type SortState } from '@/components/tables';
import { preferredPageSize } from '@/features/preferences/preferences';
import { Button, Card, Input, Select, StatCard } from '@/components/ui';
import { seriesColor } from '@/config/chart-theme';
import { useCurrentAdmin } from '@/features/auth/admin-session';
import {
  getSales,
  listPayments,
  PAYMENT_METHOD_LABELS,
  voidPayment,
  type PaymentListItem,
  type PaymentMethod,
  type PaymentSortKey,
  type SalesData,
} from '@/features/subscriptions/api';
import { PaymentStatusBadge } from '@/features/subscriptions/badges';
import { ReasonDialog } from '@/features/subscriptions/reason-dialog';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone, useDateRangeParam } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { formatRangeLabel, suggestGranularity, type DateRange } from '@/utils/date-range';
import { formatCompact, formatDate, formatMoney, formatNumber, formatPercent, minorDigits } from '@/utils/format';

const change = (now: number, before: number) => (before > 0 ? { ratio: (now - before) / before } : null);

/**
 * Sales and revenue (Module 10). Every amount is a payment an administrator
 * checked and recorded; voided payments are shown but never counted.
 * Nothing is estimated from prices or subscriber numbers.
 */
export function SalesPage() {
  const meta = usePageMeta();
  const { preset, range, setPreset, setCustom } = useDateRangeParam('last30');
  const granularity = suggestGranularity(range);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback((signal: AbortSignal) => getSales(range, tz, granularity, signal), [range, tz, granularity]);
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === 'ready' ? state.data : null;
  const loading = state.status === 'loading';
  const money = (v: number) => formatMoney(v, data?.currency ?? 'PKR');
  const prevCaption = (prev: number) => (prev === 0 ? 'None in the previous period' : `vs previous ${Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1} days`);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader {...meta} actions={<DateRangeFilter preset={preset} range={range} onPreset={setPreset} onCustom={setCustom} />} />

      <p className="flex items-start gap-2 rounded-card bg-info-soft px-4 py-3 text-sm text-info ring-1 ring-info/15">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Revenue here is only payments an administrator checked and recorded. Payments count on the day they were received.
      </p>

      {state.status === 'error' ? (
        <Card>
          <ErrorState title="Sales couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-8 transition-opacity', refreshing && data && 'opacity-60')} aria-busy={refreshing}>
          <section className="flex flex-col gap-3" aria-label="Totals">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Verified revenue"
                icon={<Wallet />}
                loading={loading}
                value={data?.revenueMinor ?? null}
                format={money}
                change={data ? change(data.revenueMinor, data.previousRevenueMinor) : null}
                caption={data ? prevCaption(data.previousRevenueMinor) : undefined}
              />
              <StatCard
                label="Subscription sales"
                icon={<ShoppingCart />}
                loading={loading}
                value={data?.payments ?? null}
                change={data ? change(data.payments, data.previousPayments) : null}
                caption={data ? (data.payments ? `Average ${money(data.averageMinor ?? 0)}` : 'No payments in this period') : undefined}
              />
              <StatCard
                label="New Premium subscriptions"
                icon={<CalendarPlus />}
                loading={loading}
                value={data?.newSubscriptions ?? null}
                change={data ? change(data.newSubscriptions, data.previousNewSubscriptions) : null}
                caption={data ? prevCaption(data.previousNewSubscriptions) : undefined}
              />
              <StatCard
                label="Renewals"
                icon={<RefreshCw />}
                loading={loading}
                value={data?.renewals ?? null}
                change={data ? change(data.renewals, data.previousRenewals) : null}
                caption="Days added while Premium was running"
              />
              <StatCard label="Complimentary grants" icon={<Gift />} loading={loading} value={data?.complimentary ?? null} caption="Premium given without a payment" />
              <StatCard label="Cancellations" icon={<Ban />} loading={loading} value={data?.cancellations ?? null} caption="Premium ended early by an administrator" />
              <StatCard
                label="Voided payments"
                icon={<Receipt />}
                loading={loading}
                value={data?.voided.payments ?? null}
                caption={data ? (data.voided.payments ? `${money(data.voided.amountMinor)} not counted as revenue` : 'None in this period') : undefined}
              />
            </div>
            {data?.otherCurrencies.length ? (
              <p className="text-sm text-warning">
                Also received, in another currency and not included above:{' '}
                {data.otherCurrencies.map((c) => `${formatMoney(c.amountMinor, c.currency)} (${c.payments})`).join(', ')}.
              </p>
            ) : null}
          </section>

          <section className="grid gap-4 xl:grid-cols-3" aria-label="Charts">
            <RevenueChart data={data} loading={loading} className="xl:col-span-2" />
            <MethodsCard data={data} loading={loading} />
            <NewVsRenewalChart data={data} loading={loading} className="xl:col-span-3" />
          </section>
        </div>
      )}

      <PaymentsTable range={range} rangeLabel={formatRangeLabel(range)} onChanged={() => reload(true)} />
    </div>
  );
}

interface ChartProps {
  data: SalesData | null;
  loading: boolean;
  className?: string;
}

/** The data a revenue chart needs; the dashboard passes the same shape. */
export type RevenueChartData = Pick<SalesData, 'range' | 'currency'> & { series: Pick<SalesData['series'], 'revenue'> };

export function RevenueChart({ data, loading, className, title = 'Revenue trends' }: { data: RevenueChartData | null; loading: boolean; className?: string; title?: string }) {
  const g = data?.range.granularity ?? 'day';
  const currency = data?.currency ?? 'PKR';
  const unit = 10 ** minorDigits(currency);
  // Chart in whole currency units; tooltip and table in exact money.
  const points: TimePoint[] = (data?.series.revenue ?? []).map((p) => ({ bucket: p.bucket, revenue: p.amountMinor / unit }));
  const total = data?.series.revenue.reduce((n, p) => n + p.amountMinor, 0) ?? 0;
  return (
    <ChartCard
      title={title}
      description={`Verified revenue per ${g}, in ${currency}`}
      loading={loading}
      className={className}
      emptyMessage={data && total === 0 ? 'No verified payments in this period.' : null}
      table={{
        columns: ['Period', 'Revenue', 'Payments'],
        rows: (data?.series.revenue ?? []).map((p) => [bucketLabel(p.bucket, g, true), formatMoney(p.amountMinor, currency), formatNumber(p.payments)]),
      }}>
      <TimeSeriesChart
        data={points}
        granularity={g}
        series={[{ key: 'revenue', label: 'Revenue' }]}
        formatValue={(v) => formatMoney(Math.round(v * unit), currency)}
        formatAxis={(v) => formatCompact(v)}
      />
    </ChartCard>
  );
}

function NewVsRenewalChart({ data, loading, className }: ChartProps) {
  const g = data?.range.granularity ?? 'day';
  const series = [
    { key: 'started', label: 'New subscriptions' },
    { key: 'renewed', label: 'Renewals' },
  ];
  const points: TimePoint[] = (data?.series.newSubscriptions ?? []).map((p, i) => ({
    bucket: p.bucket,
    started: p.count,
    renewed: data?.series.renewals[i]?.count ?? 0,
  }));
  const total = points.reduce((n, p) => n + Number(p.started) + Number(p.renewed), 0);
  return (
    <ChartCard
      title="Premium subscription growth"
      description={`New subscriptions and renewals per ${g}, paid or complimentary`}
      loading={loading}
      className={className}
      legend={series.map((s, i) => ({ label: s.label, color: seriesColor(i) }))}
      emptyMessage={data && total === 0 ? 'No Premium started or renewed in this period.' : null}
      table={{
        columns: ['Period', ...series.map((s) => s.label)],
        rows: points.map((p) => [bucketLabel(p.bucket, g, true), formatNumber(Number(p.started)), formatNumber(Number(p.renewed))]),
      }}>
      <TimeSeriesChart data={points} granularity={g} series={series} kind="line" />
    </ChartCard>
  );
}

/** Up to six methods: a ranked list with bars reads better than a donut. */
function MethodsCard({ data, loading }: ChartProps) {
  const total = data?.revenueMinor ?? 0;
  return (
    <ChartCard
      title="By payment method"
      description="Share of verified revenue"
      loading={loading}
      emptyMessage={data && data.byMethod.length === 0 ? 'No verified payments in this period.' : null}
      table={{
        columns: ['Method', 'Payments', 'Revenue'],
        rows: (data?.byMethod ?? []).map((m) => [PAYMENT_METHOD_LABELS[m.method], formatNumber(m.payments), formatMoney(m.amountMinor, data!.currency)]),
      }}>
      <ul className="flex h-full flex-col justify-center gap-4">
        {(data?.byMethod ?? []).map((m) => {
          const share = total ? m.amountMinor / total : 0;
          return (
            <li key={m.method} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-ink">{PAYMENT_METHOD_LABELS[m.method]}</span>
                <span className="text-ink-secondary">
                  {formatMoney(m.amountMinor, data!.currency)} · {formatPercent(share, undefined, 0)}
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-surface-sunken" aria-hidden="true">
                <div className="h-2 rounded-full" style={{ width: `${Math.max(2, share * 100)}%`, background: seriesColor(0) }} />
              </div>
              <span className="text-xs text-ink-secondary">
                {m.payments} payment{m.payments === 1 ? '' : 's'}
              </span>
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}

/** Payments received in the selected range, newest first. */
function PaymentsTable({ range, rangeLabel, onChanged }: { range: DateRange; rangeLabel: string; onChanged: () => void }) {
  const admin = useCurrentAdmin();
  const toast = useToast();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [status, setStatus] = useState<'verified' | 'voided' | ''>('');
  const [sort, setSort] = useState<SortState<PaymentSortKey>>({ key: 'paidOn', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(preferredPageSize);
  const [voiding, setVoiding] = useState<PaymentListItem | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  // Any filter change goes back to page 1.
  useEffect(() => setPage(1), [search, method, status, range.from, range.to, sort.key, sort.direction, pageSize]);

  const load = useCallback(
    (signal: AbortSignal) =>
      listPayments(
        {
          from: range.from,
          to: range.to,
          search: search || undefined,
          method: method || undefined,
          status: status || undefined,
          sort: sort.key,
          dir: sort.direction,
          page,
          pageSize,
        },
        signal,
      ),
    [range.from, range.to, search, method, status, sort.key, sort.direction, page, pageSize],
  );
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === 'ready' ? state.data : null;

  const columns: Column<PaymentListItem, PaymentSortKey | 'user' | 'method' | 'status' | 'days' | 'actions'>[] = [
    { key: 'paidOn', header: 'Received', sortable: true, className: 'whitespace-nowrap', cell: (p) => formatDate(p.paidOn) },
    {
      key: 'user',
      header: 'User',
      cell: (p) => (
        <span className="min-w-0">
          <span className="block truncate font-semibold">{p.user.fullName}</span>
          <span className="block truncate text-xs text-ink-secondary">{p.user.email}</span>
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      sortable: true,
      align: 'right',
      className: 'whitespace-nowrap',
      cell: (p) => <span className={cn('font-semibold', p.status === 'voided' && 'text-ink-muted line-through')}>{formatMoney(p.amountMinor, p.currency)}</span>,
    },
    {
      key: 'method',
      header: 'Method',
      className: 'hidden md:table-cell',
      cell: (p) => (
        <span>
          {PAYMENT_METHOD_LABELS[p.method]}
          {p.reference ? <span className="block font-mono text-xs text-ink-secondary">{p.reference}</span> : null}
        </span>
      ),
    },
    { key: 'days', header: 'For', className: 'hidden lg:table-cell whitespace-nowrap', cell: (p) => (p.days ? `${p.days} days · ${p.kind === 'new' ? 'new' : 'renewal'}` : '—') },
    {
      key: 'status',
      header: 'Status',
      cell: (p) => (
        <span className="flex flex-col items-start gap-0.5">
          <PaymentStatusBadge status={p.status} />
          <span className="text-xs text-ink-secondary">{p.status === 'voided' ? p.voidReason : `Checked by ${p.verifiedBy}`}</span>
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (p) =>
        p.status === 'verified' && admin.role === 'super_admin' ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              setVoiding(p);
            }}
            aria-label={`Void ${formatMoney(p.amountMinor, p.currency)} from ${p.user.fullName}`}>
            Void
          </Button>
        ) : null,
    },
  ];

  return (
    <section aria-label="Payments" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-bold tracking-wide text-ink-secondary uppercase">Payments</h2>
        <span className="text-sm text-ink-secondary">{rangeLabel}</span>
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <label className="min-w-56 flex-1">
            <span className="sr-only">Filter payments by user or reference</span>
            <Input type="search" leadingIcon={<Search />} placeholder="Search by user or reference" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Method
            <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | '')} className="w-40">
              <option value="">All methods</option>
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Status
            <Select value={status} onChange={(e) => setStatus(e.target.value as 'verified' | 'voided' | '')} className="w-36">
              <option value="">All</option>
              <option value="verified">Verified</option>
              <option value="voided">Voided</option>
            </Select>
          </label>
        </div>
        {state.status === 'error' ? (
          <ErrorState title="Payments couldn’t load" message={state.error.message} onRetry={() => reload()} />
        ) : (
          <div className={refreshing && data ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <DataTable
              caption="Payments"
              columns={columns}
              rows={data?.items ?? []}
              getRowId={(p) => p.id}
              loading={state.status === 'loading'}
              sort={sort}
              onSortChange={(s) => setSort(s as SortState<PaymentSortKey>)}
              onRowClick={(p) => navigate(`/users/${p.user.id}`)}
              empty={<EmptyState title="No payments" message="No payments in this period match these filters." icon={<Receipt />} />}
            />
            {data && data.total > 0 ? (
              <Pagination page={page} pageSize={pageSize} total={data.total} disabled={refreshing} onPageChange={setPage} onPageSizeChange={setPageSize} />
            ) : null}
          </div>
        )}
      </Card>

      {voiding ? (
        <ReasonDialog
          title="Void this payment?"
          message={
            <>
              <strong className="text-ink">{formatMoney(voiding.amountMinor, voiding.currency)}</strong> from {voiding.user.fullName}, received{' '}
              {formatDate(voiding.paidOn)}, stays on record but no longer counts as revenue. The subscription doesn’t change.
            </>
          }
          confirmLabel="Void payment"
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            await voidPayment(voiding.id, reason);
            toast.show('The payment was voided.');
            setVoiding(null);
            reload(true);
            onChanged();
          }}
        />
      ) : null}
    </section>
  );
}

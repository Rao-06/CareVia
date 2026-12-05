import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { HeartHandshake, Link2, Link2Off, MailPlus, Search, ShieldCheck, UserPlus, Users, UsersRound } from 'lucide-react';

import { ChartCard } from '@/components/charts/chart-card';
import { bucketLabel, TimeSeriesChart, type TimePoint } from '@/components/charts/time-series-chart';
import { EmptyState, ErrorState } from '@/components/feedback';
import { DateRangeFilter } from '@/components/filters/date-range-filter';
import { PageHeader } from '@/components/header/page-header';
import { DataTable, Pagination, type Column, type SortState } from '@/components/tables';
import { preferredPageSize } from '@/features/preferences/preferences';
import { AccountStatusBadge, Card, Input, Select, StatCard } from '@/components/ui';
import { seriesColor } from '@/config/chart-theme';
import {
  CONNECTION_STATUS_LABELS,
  getCaregiverOverview,
  listCaregivers,
  type CaregiverListItem,
  type CaregiverOverview,
  type CaregiverSortKey,
  type ConnectionStatusKey,
} from '@/features/caregivers/api';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone, useDateRangeParam } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { rangeDayCount, suggestGranularity } from '@/utils/date-range';
import { formatDate, formatNumber, formatPercent } from '@/utils/format';

const change = (now: number, before: number) => (before > 0 ? { ratio: (now - before) / before } : null);

/**
 * Caregiver overview (Module 11): how many caregivers there are, how they
 * connect to patients, and the caregiver accounts. Never what a caregiver
 * can see, dose activity or anything medical.
 */
export function CaregiversPage() {
  const meta = usePageMeta();
  const { preset, range, setPreset, setCustom } = useDateRangeParam('last30');
  const granularity = suggestGranularity(range);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback((signal: AbortSignal) => getCaregiverOverview(range, tz, granularity, signal), [range, tz, granularity]);
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === 'ready' ? state.data : null;
  const loading = state.status === 'loading';
  const days = rangeDayCount(range);
  const prevCaption = (prev: number) => (prev === 0 ? 'None in the previous period' : `vs previous ${days} days`);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader {...meta} actions={<DateRangeFilter preset={preset} range={range} onPreset={setPreset} onCustom={setCustom} />} />

      <p className="flex items-start gap-2 rounded-card bg-info-soft px-4 py-3 text-sm text-info ring-1 ring-info/15">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Connections only: who looks after whom and when. What a caregiver is allowed to see, dose activity and medical information are never shown here.
      </p>

      {state.status === 'error' ? (
        <Card>
          <ErrorState title="Caregiver figures couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-8 transition-opacity', refreshing && data && 'opacity-60')} aria-busy={refreshing}>
          <section aria-label="Today" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold tracking-wide text-ink-secondary uppercase">Right now</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Caregiver accounts" icon={<HeartHandshake />} loading={loading} value={data?.caregivers ?? null} caption="Accepted at least one invitation" />
              <StatCard
                label="Caregivers connected now"
                icon={<UsersRound />}
                loading={loading}
                value={data?.activeCaregivers ?? null}
                caption={data?.caregivers ? `${formatPercent(data.activeCaregivers / data.caregivers, undefined, 0)} of caregiver accounts` : undefined}
              />
              <StatCard label="Patients with a caregiver" icon={<Users />} loading={loading} value={data?.patientsWithCaregivers ?? null} caption={data ? `${formatNumber(data.activeConnections)} active connections` : undefined} />
              <StatCard
                label="Patients per caregiver"
                icon={<Link2 />}
                loading={loading}
                value={data ? (data.averagePatientsPerCaregiver ?? 0) : null}
                format={(v) => v.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                caption="Average, among connected caregivers"
              />
            </div>
          </section>

          <section aria-label="In this period" className="flex flex-col gap-3">
            <h2 className="text-sm font-bold tracking-wide text-ink-secondary uppercase">In this period</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="New caregivers"
                icon={<UserPlus />}
                loading={loading}
                value={data?.newCaregivers ?? null}
                change={data ? change(data.newCaregivers, data.previousNewCaregivers) : null}
                caption={data ? prevCaption(data.previousNewCaregivers) : undefined}
              />
              <StatCard
                label="New connections"
                icon={<Link2 />}
                loading={loading}
                value={data?.newConnections ?? null}
                change={data ? change(data.newConnections, data.previousNewConnections) : null}
                caption={data ? prevCaption(data.previousNewConnections) : undefined}
              />
              <StatCard label="Invitations sent" icon={<MailPlus />} loading={loading} value={data?.invitationsSent ?? null} caption="By patients, to caregivers" />
              <StatCard label="Connections ended" icon={<Link2Off />} loading={loading} value={data?.endedConnections ?? null} caption="Removed by a patient or left by a caregiver" />
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-3" aria-label="Charts">
            <ConnectionTrends data={data} loading={loading} className="xl:col-span-2" />
            <ConnectionStatusCard data={data} loading={loading} />
          </section>
        </div>
      )}

      <CaregiverTable />
    </div>
  );
}

interface ChartProps {
  data: CaregiverOverview | null;
  loading: boolean;
  className?: string;
}

function ConnectionTrends({ data, loading, className }: ChartProps) {
  const g = data?.range.granularity ?? 'day';
  const series = [
    { key: 'connections', label: 'New connections' },
    { key: 'invitations', label: 'Invitations sent' },
    { key: 'ended', label: 'Connections ended' },
  ];
  const points: TimePoint[] = (data?.series.newConnections ?? []).map((p, i) => ({
    bucket: p.bucket,
    connections: p.count,
    invitations: data?.series.invitations[i]?.count ?? 0,
    ended: data?.series.endedConnections[i]?.count ?? 0,
  }));
  const total = points.reduce((n, p) => n + Number(p.connections) + Number(p.invitations) + Number(p.ended), 0);
  return (
    <ChartCard
      title="Connection trends"
      description={`Invitations, new connections and ended connections per ${g}`}
      loading={loading}
      className={className}
      legend={series.map((s, i) => ({ label: s.label, color: seriesColor(i) }))}
      emptyMessage={data && total === 0 ? 'No invitations or connections in this period.' : null}
      table={{
        columns: ['Period', ...series.map((s) => s.label), 'New caregivers'],
        rows: points.map((p, i) => [
          bucketLabel(p.bucket, g, true),
          formatNumber(Number(p.connections)),
          formatNumber(Number(p.invitations)),
          formatNumber(Number(p.ended)),
          formatNumber(data?.series.newCaregivers[i]?.count ?? 0),
        ]),
      }}>
      <TimeSeriesChart data={points} granularity={g} series={series} kind="line" />
    </ChartCard>
  );
}

const STATUS_ORDER: ConnectionStatusKey[] = ['active', 'pending', 'expired', 'declined', 'cancelled', 'revoked', 'left'];

/** Seven statuses: a ranked list with bars, not a donut. */
function ConnectionStatusCard({ data, loading }: ChartProps) {
  const rows = STATUS_ORDER.map((k) => ({ key: k, n: data?.connectionStatus[k] ?? 0 }));
  const total = rows.reduce((n, r) => n + r.n, 0);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ChartCard
      title="Invitations and connections by status"
      description="Every invitation ever sent, as it stands today"
      loading={loading}
      emptyMessage={data && total === 0 ? 'No invitations have been sent yet.' : null}
      height={300}
      table={{ columns: ['Status', 'Count', 'Meaning'], rows: rows.map((r) => [CONNECTION_STATUS_LABELS[r.key].label, formatNumber(r.n), CONNECTION_STATUS_LABELS[r.key].hint]) }}>
      <ul className="flex h-full flex-col justify-center gap-3">
        {rows.map((r) => (
          <li key={r.key} className="text-sm" title={CONNECTION_STATUS_LABELS[r.key].hint}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-ink">{CONNECTION_STATUS_LABELS[r.key].label}</span>
              <span className="text-ink-secondary">{formatNumber(r.n)}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-surface-sunken" aria-hidden="true">
              {r.n ? <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (r.n / max) * 100)}%`, background: seriesColor(0) }} /> : null}
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

/** Caregiver accounts, most patients first. A row opens the user's details. */
function CaregiverTable() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [connection, setConnection] = useState<'active' | 'ended' | ''>('');
  const [sort, setSort] = useState<SortState<CaregiverSortKey>>({ key: 'patients', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(preferredPageSize);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  useEffect(() => setPage(1), [search, connection, sort.key, sort.direction, pageSize]);

  const load = useCallback(
    (signal: AbortSignal) =>
      listCaregivers({ search: search || undefined, connection: connection || undefined, sort: sort.key, dir: sort.direction, page, pageSize }, signal),
    [search, connection, sort.key, sort.direction, page, pageSize],
  );
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === 'ready' ? state.data : null;

  const columns: Column<CaregiverListItem, CaregiverSortKey | 'status' | 'ever'>[] = [
    {
      key: 'name',
      header: 'Caregiver',
      sortable: true,
      cell: (c) => (
        <span className="min-w-0">
          <span className="block truncate font-semibold">{c.fullName}</span>
          <span className="block truncate text-xs text-ink-secondary">{c.email}</span>
        </span>
      ),
    },
    { key: 'patients', header: 'Looks after now', sortable: true, align: 'right', cell: (c) => formatNumber(c.activePatients) },
    { key: 'ever', header: 'Patients ever', align: 'right', className: 'hidden md:table-cell', cell: (c) => formatNumber(c.patientsEver) },
    { key: 'firstConnected', header: 'First connected', sortable: true, className: 'hidden lg:table-cell whitespace-nowrap', cell: (c) => formatDate(c.firstConnectedAt) },
    { key: 'lastConnected', header: 'Latest connection', sortable: true, className: 'hidden sm:table-cell whitespace-nowrap', cell: (c) => formatDate(c.lastConnectedAt) },
    { key: 'status', header: 'Account', cell: (c) => <AccountStatusBadge status={c.status} /> },
  ];

  return (
    <section aria-label="Caregiver accounts" className="flex flex-col gap-3">
      <h2 className="text-sm font-bold tracking-wide text-ink-secondary uppercase">Caregiver accounts</h2>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <label className="min-w-56 flex-1">
            <span className="sr-only">Filter caregivers by name or email</span>
            <Input type="search" leadingIcon={<Search />} placeholder="Search by name or email" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Connection
            <Select value={connection} onChange={(e) => setConnection(e.target.value as 'active' | 'ended' | '')} className="w-48">
              <option value="">All caregivers</option>
              <option value="active">Connected now</option>
              <option value="ended">No current connection</option>
            </Select>
          </label>
        </div>
        {state.status === 'error' ? (
          <ErrorState title="Caregivers couldn’t load" message={state.error.message} onRetry={() => reload()} />
        ) : (
          <div className={refreshing && data ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <DataTable
              caption="Caregiver accounts"
              columns={columns}
              rows={data?.items ?? []}
              getRowId={(c) => c.id}
              loading={state.status === 'loading'}
              sort={sort}
              onSortChange={(s) => setSort(s as SortState<CaregiverSortKey>)}
              onRowClick={(c) => navigate(`/users/${c.id}`)}
              empty={
                <EmptyState
                  title="No caregivers"
                  message={search || connection ? 'No caregiver matches these filters.' : 'Nobody has accepted a caregiver invitation yet.'}
                  icon={<HeartHandshake />}
                />
              }
            />
            {data && data.total > 0 ? (
              <Pagination page={page} pageSize={pageSize} total={data.total} disabled={refreshing} onPageChange={setPage} onPageSizeChange={setPageSize} />
            ) : null}
          </div>
        )}
      </Card>
    </section>
  );
}

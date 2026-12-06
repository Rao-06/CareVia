import { useCallback, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Ban, CalendarPlus, Crown, CreditCard, HeartHandshake, Link2, ShoppingCart, User, UserCheck, Users, Wallet, CircleOff } from 'lucide-react';

import { ChartCard } from '@/components/charts/chart-card';
import { DonutChart } from '@/components/charts/donut-chart';
import { bucketLabel, TimeSeriesChart, type TimePoint } from '@/components/charts/time-series-chart';
import { ErrorState } from '@/components/feedback';
import { DateRangeFilter } from '@/components/filters/date-range-filter';
import { PageHeader } from '@/components/header/page-header';
import { Card, StatCard } from '@/components/ui';
import { seriesColor } from '@/config/chart-theme';
import { getDashboard, type DashboardData } from '@/features/dashboard/api';
import { getPlans } from '@/features/plans/api';
import { usePlansMode } from '@/features/plans/plans-mode';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone, useDateRangeParam } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { formatRangeLabel, suggestGranularity } from '@/utils/date-range';
import { formatMoney, formatNumber } from '@/utils/format';
import { RevenueChart } from '@/pages/sales/sales-page';

/** Change vs the previous period, or nothing when there is no base to compare with. */
function change(now: number, before: number) {
  return before > 0 ? { ratio: (now - before) / before } : null;
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-bold tracking-wide text-ink-secondary uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Main dashboard (Module 5). Every figure comes from GET /admin/dashboard
 * and follows the date filter where the data has dates. Revenue is verified
 * payments only.
 */
export function DashboardPage() {
  const meta = usePageMeta();
  const { preset, range, setPreset, setCustom } = useDateRangeParam('last30');
  const granularity = suggestGranularity(range);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback((signal: AbortSignal) => getDashboard(range, tz, granularity, signal), [range, tz, granularity]);
  const { state, reload, refreshing } = useApiResource(load);
  // Plans off: everything is free, so plan, subscription and sales figures are hidden.
  const { plansEnabled } = usePlansMode();

  const data = state.status === 'ready' ? state.data : null;
  const loading = state.status === 'loading';
  const periodCaption = `vs previous ${formatNumber(Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1)} days`;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        {...meta}
        actions={<DateRangeFilter preset={preset} range={range} onPreset={setPreset} onCustom={setCustom} />}
      />

      {plansEnabled ? (
        <PremiumPriceNotice />
      ) : (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-card bg-mint px-4 py-3 text-sm text-primary-deep ring-1 ring-emerald/20">
          <strong className="font-bold">Plans are off:</strong> Carevia is free for everyone, so plan, subscription and sales figures are hidden.
          <Link to="/plans" className="focus-ring rounded font-bold underline">
            Plans
          </Link>
        </p>
      )}

      {state.status === 'error' ? (
        <Card>
          <ErrorState title="The dashboard couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-8 transition-opacity', refreshing && data && 'opacity-60')} aria-busy={refreshing}>
          <Section title="Accounts">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard label="Total registered users" icon={<Users />} loading={loading} value={data?.accounts.total ?? null} caption="All accounts except deleted ones" />
              <StatCard
                label="New registrations"
                icon={<CalendarPlus />}
                loading={loading}
                value={data?.accounts.newInRange ?? null}
                change={data ? change(data.accounts.newInRange, data.accounts.newInPreviousRange) : null}
                caption={data && data.accounts.newInPreviousRange === 0 ? `None in the previous period` : periodCaption}
              />
              <StatCard label="Active users" icon={<UserCheck />} loading={loading} value={data?.accounts.active ?? null} caption="Accounts that can sign in" />
              <StatCard label="Deactivated users" icon={<Ban />} loading={loading} value={data?.accounts.deactivated ?? null} caption="Stopped by an administrator" />
              {plansEnabled ? (
                <>
                  <StatCard label="Basic users" icon={<User />} loading={loading} value={data?.plans.basic ?? null} caption="On the free plan today" />
                  <StatCard label="Premium users" icon={<Crown />} loading={loading} value={data?.plans.premium ?? null} caption="With Premium running today" />
                </>
              ) : null}
            </div>
          </Section>

          {plansEnabled ? (
          <Section title="Subscriptions and sales" aside={<Link to="/sales" className="focus-ring rounded text-sm font-semibold text-primary hover:underline">Sales and revenue</Link>}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Active Premium subscriptions" icon={<CreditCard />} loading={loading} value={data?.subscriptions.activePremium ?? null} caption="Premium running today" />
              <StatCard
                label="Expired Premium subscriptions"
                icon={<CircleOff />}
                loading={loading}
                value={data?.subscriptions.expiredPremium ?? null}
                caption={data ? `Ran out without renewal · ${formatNumber(data.subscriptions.cancelledPremium)} cancelled` : undefined}
              />
              <StatCard
                label="Subscription sales"
                icon={<ShoppingCart />}
                loading={loading}
                value={data?.sales.subscriptionSales ?? null}
                change={data ? change(data.sales.subscriptionSales, data.sales.previousSubscriptionSales) : null}
                caption={data ? (data.sales.previousSubscriptionSales === 0 ? 'Verified payments · none in the previous period' : `Verified payments, ${periodCaption}`) : undefined}
              />
              <StatCard
                label="Total verified revenue"
                icon={<Wallet />}
                loading={loading}
                value={data?.sales.verifiedRevenue ?? null}
                format={(v) => formatMoney(v, data?.sales.currency ?? 'PKR')}
                change={data ? change(data.sales.verifiedRevenue, data.sales.previousVerifiedRevenue) : null}
                caption={formatRangeLabel(range)}
              />
            </div>
          </Section>
          ) : null}

          <Section title="Caregivers">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Caregiver accounts" icon={<HeartHandshake />} loading={loading} value={data?.caregivers.accounts ?? null} caption="Accounts that have accepted an invitation" />
              <StatCard
                label="Active connections"
                icon={<Link2 />}
                loading={loading}
                value={data?.caregivers.activeConnections ?? null}
                caption={data ? `${formatNumber(data.caregivers.pendingInvites)} invitation${data.caregivers.pendingInvites === 1 ? '' : 's'} waiting` : undefined}
              />
              <StatCard
                label="New connections"
                icon={<CalendarPlus />}
                loading={loading}
                value={data?.caregivers.newConnectionsInRange ?? null}
                change={data ? change(data.caregivers.newConnectionsInRange, data.caregivers.newConnectionsInPreviousRange) : null}
                caption={data && data.caregivers.newConnectionsInPreviousRange === 0 ? 'None in the previous period' : periodCaption}
              />
              <StatCard label="Ended connections" icon={<CircleOff />} loading={loading} value={data?.caregivers.endedConnections ?? null} caption="Removed by the patient or caregiver" />
            </div>
          </Section>

          <Section title="Trends" aside={<span className="text-sm text-ink-secondary">{formatRangeLabel(range)}</span>}>
            <div className="grid gap-4 xl:grid-cols-3">
              <RegistrationsChart data={data} loading={loading} className="xl:col-span-2" />
              <StatusChart data={data} loading={loading} />
              <CaregiverChart data={data} loading={loading} className="xl:col-span-2" />
              {plansEnabled ? (
                <>
                  <PlanMixChart data={data} loading={loading} />
                  <RevenueChart
                    loading={loading}
                    className="xl:col-span-3"
                    data={data ? { range: data.range, currency: data.sales.currency, series: { revenue: data.series.revenue } } : null}
                  />
                </>
              ) : null}
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}

interface ChartProps {
  data: DashboardData | null;
  loading: boolean;
  className?: string;
}

function RegistrationsChart({ data, loading, className }: ChartProps) {
  const g = data?.range.granularity ?? 'day';
  const points: TimePoint[] = (data?.series.registrations ?? []).map((p) => ({ bucket: p.bucket, registrations: p.count }));
  const total = points.reduce((n, p) => n + Number(p.registrations), 0);
  return (
    <ChartCard
      title="User registration trends"
      description={`New accounts per ${g}`}
      loading={loading}
      className={className}
      emptyMessage={data && total === 0 ? 'No one registered in this period.' : null}
      table={{ columns: ['Period', 'New accounts'], rows: points.map((p) => [bucketLabel(p.bucket, g, true), formatNumber(Number(p.registrations))]) }}>
      <TimeSeriesChart data={points} granularity={g} series={[{ key: 'registrations', label: 'New accounts' }]} />
    </ChartCard>
  );
}

function StatusChart({ data, loading, className }: ChartProps) {
  const slices = data
    ? [
        { label: 'Active', value: data.accounts.active },
        { label: 'Deactivated', value: data.accounts.deactivated },
      ]
    : [];
  return (
    <ChartCard
      title="Active vs deactivated"
      description="All accounts today, whatever the date filter"
      loading={loading}
      className={className}
      emptyMessage={data && data.accounts.total === 0 ? 'There are no accounts yet.' : null}
      table={{ columns: ['Status', 'Accounts'], rows: slices.map((s) => [s.label, formatNumber(s.value)]) }}>
      <DonutChart slices={slices} totalLabel="accounts" />
    </ChartCard>
  );
}

function CaregiverChart({ data, loading, className }: ChartProps) {
  const g = data?.range.granularity ?? 'day';
  const series = [
    { key: 'caregivers', label: 'New caregiver accounts' },
    { key: 'connections', label: 'New connections' },
  ];
  const points: TimePoint[] = (data?.series.connections ?? []).map((p, i) => ({
    bucket: p.bucket,
    connections: p.count,
    caregivers: data?.series.caregiverAccounts[i]?.count ?? 0,
  }));
  const total = points.reduce((n, p) => n + Number(p.connections) + Number(p.caregivers), 0);
  return (
    <ChartCard
      title="Caregiver registration and connection trends"
      description={`Per ${g}. A caregiver account counts from its first accepted invitation.`}
      loading={loading}
      className={className}
      legend={series.map((s, i) => ({ label: s.label, color: seriesColor(i) }))}
      emptyMessage={data && total === 0 ? 'No caregiver joined or connected in this period.' : null}
      table={{
        columns: ['Period', ...series.map((s) => s.label)],
        rows: points.map((p) => [bucketLabel(p.bucket, g, true), formatNumber(Number(p.caregivers)), formatNumber(Number(p.connections))]),
      }}>
      <TimeSeriesChart data={points} granularity={g} series={series} kind="line" />
    </ChartCard>
  );
}

function PlanMixChart({ data, loading, className }: ChartProps) {
  const slices = data
    ? [
        { label: 'Basic', value: data.plans.basic },
        { label: 'Premium', value: data.plans.premium },
      ]
    : [];
  return (
    <ChartCard
      title="Basic vs Premium users"
      description="All accounts today, whatever the date filter"
      loading={loading}
      className={className}
      emptyMessage={data && data.plans.basic + data.plans.premium === 0 ? 'There are no accounts yet.' : null}
      table={{ columns: ['Plan', 'Accounts'], rows: slices.map((s) => [s.label, formatNumber(s.value)]) }}>
      <DonutChart slices={slices} totalLabel="accounts" />
    </ChartCard>
  );
}

/**
 * While Premium has no price, the app can't show one and nobody can pay for
 * it: say so where every administrator looks first.
 */
function PremiumPriceNotice() {
  const { state } = useApiResource(useCallback((signal: AbortSignal) => getPlans(signal), []));
  if (state.status !== 'ready') return null;
  const premium = state.data.plans.find((p) => p.code === 'premium');
  if (!premium || !premium.active || (premium.priceMinor !== null && premium.periodMonths !== null)) return null;
  return (
    <div role="status" className="flex flex-wrap items-start gap-3 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning ring-1 ring-warning/20">
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <strong className="font-bold">The Premium price isn’t set.</strong> People using the app see “Price coming soon” and can’t pay for Premium until a
        super administrator sets the price and how long one payment lasts.
      </p>
      <Link to="/plans" className="focus-ring rounded font-bold underline">
        Set the price in Plans
      </Link>
    </div>
  );
}

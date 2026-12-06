import { useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import { FileBarChart } from 'lucide-react';

import { ChartCard } from '@/components/charts/chart-card';
import { bucketLabel, TimeSeriesChart, type TimePoint } from '@/components/charts/time-series-chart';
import { ErrorState } from '@/components/feedback';
import { DateRangeFilter } from '@/components/filters/date-range-filter';
import { PageHeader } from '@/components/header/page-header';
import { buttonClass, Card } from '@/components/ui';
import { seriesColor } from '@/config/chart-theme';
import { getReport, type Report } from '@/features/reports/api';
import { ReportCharts, ReportSummary } from '@/features/reports/report-view';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone, useDateRangeParam } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { suggestGranularity } from '@/utils/date-range';
import { formatNumber } from '@/utils/format';
import { usePlansMode } from '@/features/plans/plans-mode';

/**
 * Analytics (Module 12): platform trends over time, from the platform report.
 * Same numbers as the report, drawn as charts; the report has the tables and
 * the CSV download.
 */
export function AnalyticsPage() {
  const meta = usePageMeta();
  const { preset, range, setPreset, setCustom } = useDateRangeParam('last30');
  const granularity = suggestGranularity(range);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback((signal: AbortSignal) => getReport('platform', range, tz, granularity, signal), [range, tz, granularity]);
  const { state, reload, refreshing } = useApiResource(load);
  const report = state.status === 'ready' ? state.data : null;
  // Plans off: Premium and revenue charts are hidden (everything is free).
  const { plansEnabled } = usePlansMode();
  const loading = state.status === 'loading';

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        {...meta}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter preset={preset} range={range} onPreset={setPreset} onCustom={setCustom} />
            <Link to={`/reports/platform?${new URLSearchParams(window.location.search).toString()}`} className={buttonClass('secondary', 'md')}>
              <FileBarChart aria-hidden="true" /> Platform report
            </Link>
          </div>
        }
      />

      {state.status === 'error' ? (
        <Card>
          <ErrorState title="Analytics couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-8 transition-opacity', refreshing && report && 'opacity-60')} aria-busy={refreshing}>
          <section aria-label="Summary">
            <ReportSummary report={report} loading={loading} skeleton={7} />
          </section>
          <section aria-label="Trends" className="grid gap-4 xl:grid-cols-2">
            <PairChart
              report={report}
              loading={loading}
              title="Registrations and sign-ins"
              keys={[
                ['registrations', 'New registrations'],
                ['signIns', 'Sign-ins'],
              ]}
            />
            <PairChart
              report={report}
              loading={loading}
              title={plansEnabled ? 'Premium and caregiver growth' : 'Caregiver growth'}
              keys={
                plansEnabled
                  ? [
                      ['premiumStarts', 'Premium started'],
                      ['connections', 'New caregiver connections'],
                    ]
                  : [['connections', 'New caregiver connections']]
              }
            />
          </section>
          {plansEnabled ? (
            <section aria-label="Revenue">
              <ReportCharts report={report ? { ...report, series: { ...report.series, columns: report.series.columns.filter((c) => c.format === 'money') } } : null} loading={loading} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Two count series that belong together, on one chart. */
function PairChart({ report, loading, title, keys }: { report: Report | null; loading: boolean; title: string; keys: [string, string][] }) {
  const g = report?.range.granularity ?? 'day';
  const rows = (report?.series.rows ?? []) as TimePoint[];
  const total = rows.reduce((n, r) => n + keys.reduce((m, [k]) => m + Number(r[k] ?? 0), 0), 0);
  return (
    <ChartCard
      title={title}
      description={`Per ${g}`}
      loading={loading}
      legend={keys.map(([, label], i) => ({ label, color: seriesColor(i) }))}
      emptyMessage={report && total === 0 ? 'Nothing in this period.' : null}
      table={{ columns: ['Period', ...keys.map(([, l]) => l)], rows: rows.map((r) => [bucketLabel(r.bucket, g, true), ...keys.map(([k]) => formatNumber(Number(r[k] ?? 0)))]) }}>
      <TimeSeriesChart data={rows} granularity={g} series={keys.map(([key, label]) => ({ key, label }))} kind="line" />
    </ChartCard>
  );
}

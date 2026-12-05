import { ChartCard } from '@/components/charts/chart-card';
import { bucketLabel, TimeSeriesChart, type TimePoint } from '@/components/charts/time-series-chart';
import { Card, CardHeader, StatCard } from '@/components/ui';
import { seriesColor } from '@/config/chart-theme';
import { formatCompact, formatMoney, formatNumber, minorDigits } from '@/utils/format';

import type { Report, ReportColumn } from './api';

/** A report value as text: money in the report's currency, counts grouped. */
export function formatReportValue(format: ReportColumn['format'], value: string | number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (format === 'money') return formatMoney(value, currency);
  if (format === 'decimal') return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return formatNumber(value);
}

/** The report's headline figures. `skeleton` is how many cards to show while loading. */
export function ReportSummary({ report, loading, skeleton = 8 }: { report: Report | null; loading: boolean; skeleton?: number }) {
  if (!report) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: skeleton }, (_, i) => (
          <StatCard key={i} label="Loading" value={null} loading={loading} />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {report.summary.map((s) => (
        <StatCard
          key={s.key}
          label={s.label}
          value={s.value}
          format={(v) => formatReportValue(s.format, v, report.currency)}
          caption={s.note ?? 'In this period'}
          unavailableReason={s.value === null ? 'Nothing to average in this period' : undefined}
        />
      ))}
    </div>
  );
}

/**
 * The period figures as charts. Counts share one chart; each money column
 * gets its own, so two scales never share an axis.
 */
export function ReportCharts({ report, loading, countTitle = 'Activity over time' }: { report: Report | null; loading: boolean; countTitle?: string }) {
  const g = report?.range.granularity ?? 'day';
  const cols = report?.series.columns ?? [];
  const rows = report?.series.rows ?? [];
  const countCols = cols.filter((c) => c.format !== 'money');
  const moneyCols = cols.filter((c) => c.format === 'money');
  const currency = report?.currency ?? 'PKR';
  const unit = 10 ** minorDigits(currency);
  const sum = (key: string) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {loading || countCols.length ? (
        <ChartCard
          title={countCols.length === 1 ? countCols[0]!.label : countTitle}
          description={`Per ${g}`}
          loading={loading}
          className={moneyCols.length ? undefined : 'xl:col-span-2'}
          legend={countCols.length > 1 ? countCols.map((c, i) => ({ label: c.label, color: seriesColor(i) })) : undefined}
          emptyMessage={report && countCols.every((c) => sum(c.key) === 0) ? 'Nothing happened in this period.' : null}
          table={{
            columns: ['Period', ...countCols.map((c) => c.label)],
            rows: rows.map((r) => [bucketLabel(r.bucket, g, true), ...countCols.map((c) => formatReportValue(c.format, r[c.key], currency))]),
          }}>
          <TimeSeriesChart
            data={rows as TimePoint[]}
            granularity={g}
            series={countCols.map((c) => ({ key: c.key, label: c.label }))}
            kind={countCols.length > 1 ? 'line' : 'bar'}
          />
        </ChartCard>
      ) : null}
      {moneyCols.map((c) => (
        <ChartCard
          key={c.key}
          title={c.label}
          description={`Verified payments per ${g}, in ${currency}`}
          loading={loading}
          emptyMessage={report && sum(c.key) === 0 ? 'No verified payments in this period.' : null}
          table={{ columns: ['Period', c.label], rows: rows.map((r) => [bucketLabel(r.bucket, g, true), formatMoney(r[c.key] ?? 0, currency)]) }}>
          <TimeSeriesChart
            data={rows.map((r) => ({ bucket: r.bucket, [c.key]: (r[c.key] ?? 0) / unit }))}
            granularity={g}
            series={[{ key: c.key, label: c.label }]}
            formatValue={(v) => formatMoney(Math.round(v * unit), currency)}
            formatAxis={(v) => formatCompact(v)}
          />
        </ChartCard>
      ))}
    </div>
  );
}

/** An amount without the currency, for a column whose heading names it. */
function plainAmount(minor: number, currency: string): string {
  const d = minorDigits(currency);
  return (minor / 10 ** d).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

function FigureTable({ caption, columns, rows, currency }: { caption: string; columns: ReportColumn[]; rows: Record<string, string | number>[]; currency: string }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-sunken text-xs text-ink-secondary">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-4 py-2.5 font-semibold whitespace-nowrap ${c.format === 'text' ? '' : 'text-right'}`}>
                {c.format === 'money' ? `${c.label} (${currency})` : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {columns.map((c, j) => {
                const v = r[c.key];
                const text = c.format === 'money' && typeof v === 'number' ? plainAmount(v, currency) : formatReportValue(c.format, v, currency);
                return j === 0 ? (
                  <th key={c.key} scope="row" className="px-4 py-2.5 font-semibold whitespace-nowrap text-ink">
                    {text}
                  </th>
                ) : (
                  <td key={c.key} className={`px-4 py-2.5 whitespace-nowrap tabular-nums ${c.format === 'text' ? '' : 'text-right'}`}>
                    {text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every period's figures, then the report's breakdown tables. Printed as they are. */
export function ReportTables({ report }: { report: Report }) {
  const g = report.range.granularity;
  const periodColumns: ReportColumn[] = [{ key: 'period', label: 'Period', format: 'text' }, ...report.series.columns];
  const periodRows = report.series.rows.map((r) => ({ ...r, period: bucketLabel(r.bucket, g, true) }));
  return (
    <>
      <Card className="report-block">
        <CardHeader title={`Figures per ${g}`} description={`${report.series.rows.length} period${report.series.rows.length === 1 ? '' : 's'}`} />
        <FigureTable caption={`Figures per ${g}`} columns={periodColumns} rows={periodRows} currency={report.currency} />
      </Card>
      {report.tables.map((t) => (
        <Card key={t.title} className="report-block">
          <CardHeader title={t.title} />
          {t.rows.length ? (
            <FigureTable caption={t.title} columns={t.columns} rows={t.rows} currency={report.currency} />
          ) : (
            <p className="px-5 pb-5 text-sm text-ink-muted">Nothing in this period.</p>
          )}
        </Card>
      ))}
    </>
  );
}

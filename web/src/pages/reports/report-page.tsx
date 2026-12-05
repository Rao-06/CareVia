import { useCallback, useMemo, useState } from 'react';
import { Download, Printer, ShieldCheck } from 'lucide-react';

import { ErrorState } from '@/components/feedback';
import { DateRangeFilter } from '@/components/filters/date-range-filter';
import { PageHeader } from '@/components/header/page-header';
import { Button, buttonClass, Card, Select } from '@/components/ui';
import { getReport, reportCsvUrl, type ReportKind } from '@/features/reports/api';
import { ReportCharts, ReportSummary, ReportTables } from '@/features/reports/report-view';
import { useApiResource } from '@/hooks/use-api-resource';
import { browserTimeZone, useDateRangeParam } from '@/hooks/use-date-range-param';
import { usePageMeta } from '@/hooks/use-page-meta';
import { cn } from '@/utils/cn';
import { formatRangeLabel, GRANULARITY_LABELS, rangeDayCount, suggestGranularity, type Granularity } from '@/utils/date-range';
import { formatDateTime } from '@/utils/format';

/** Daily figures for a three-year range would be a 1,000-row table: offer what fits. */
function granularityOptions(days: number): Granularity[] {
  const all: Granularity[] = ['day', 'week', 'month', 'year'];
  return all.filter((g) => (g === 'day' ? days <= 92 : g === 'week' ? days <= 731 && days >= 7 : g === 'month' ? days >= 28 : days >= 365));
}

/**
 * One report (Module 12): user, subscription, sales, caregiver or platform.
 * Aggregate figures only. Download as CSV (the backend records every
 * download) or print / save as PDF from the browser.
 */
export function ReportPage({ kind }: { kind: ReportKind }) {
  const meta = usePageMeta();
  const { preset, range, setPreset, setCustom } = useDateRangeParam('last30');
  const days = rangeDayCount(range);
  const options = granularityOptions(days);
  const [chosen, setChosen] = useState<Granularity | 'auto'>('auto');
  const granularity = chosen !== 'auto' && options.includes(chosen) ? chosen : suggestGranularity(range);
  const tz = useMemo(browserTimeZone, []);
  const load = useCallback((signal: AbortSignal) => getReport(kind, range, tz, granularity, signal), [kind, range, tz, granularity]);
  const { state, reload, refreshing } = useApiResource(load);
  const report = state.status === 'ready' ? state.data : null;
  const loading = state.status === 'loading';
  const [generatedAt] = useState(() => new Date());

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        {...meta}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <DateRangeFilter preset={preset} range={range} onPreset={setPreset} onCustom={setCustom} />
            <Select value={granularity} onChange={(e) => setChosen(e.target.value as Granularity)} className="w-32" aria-label="Group figures by">
              {options.map((g) => (
                <option key={g} value={g}>
                  {GRANULARITY_LABELS[g]}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">{report?.title ?? meta.title}</h2>
          <p className="text-sm text-ink-secondary">
            {formatRangeLabel(range)} · {GRANULARITY_LABELS[granularity].toLowerCase()} · {tz}
          </p>
          <p className="hidden text-xs text-ink-secondary print:block">Generated {formatDateTime(generatedAt)} from the Carevia admin dashboard.</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          {report ? (
            <a href={reportCsvUrl(kind, range, tz, granularity)} download className={buttonClass('primary', 'sm')}>
              <Download aria-hidden="true" /> Download CSV
            </a>
          ) : null}
          <Button size="sm" variant="secondary" icon={<Printer />} onClick={() => window.print()} disabled={!report}>
            Print or save PDF
          </Button>
        </div>
      </Card>

      {report ? <p className="text-sm text-ink-secondary">{report.description}</p> : null}
      <p className="no-print flex items-start gap-2 text-xs text-ink-secondary">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-emerald" />
        Totals across accounts only: no list of people and no medical information. Every download is recorded in the audit log.
      </p>

      {state.status === 'error' ? (
        <Card>
          <ErrorState title="This report couldn’t load" message={state.error.message} onRetry={() => reload()} />
        </Card>
      ) : (
        <div className={cn('flex flex-col gap-6 transition-opacity', refreshing && report && 'opacity-60')} aria-busy={refreshing}>
          <section aria-label="Summary">
            <ReportSummary report={report} loading={loading} />
          </section>
          <section aria-label="Charts" className="report-block">
            <ReportCharts report={report} loading={loading} />
          </section>
          {report ? (
            <section aria-label="Tables" className="flex flex-col gap-6">
              <ReportTables report={report} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

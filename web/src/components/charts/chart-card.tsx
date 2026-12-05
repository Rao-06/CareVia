import { useId, useState, type ReactNode } from 'react';
import { BarChart3, Table2 } from 'lucide-react';

import { EmptyState, ErrorState } from '@/components/feedback';
import { Card, Skeleton } from '@/components/ui';
import type { ApiError } from '@/services/api';
import { cn } from '@/utils/cn';

export interface ChartLegendItem {
  label: string;
  color: string;
}

export interface ChartTable {
  columns: string[];
  rows: (string | number)[][];
}

export interface ChartCardProps {
  title: string;
  description?: string;
  /** Legend for 2+ series (a single series is named by the title). */
  legend?: ChartLegendItem[];
  /** The same data as a table: always available, so no reader depends on colour. */
  table?: ChartTable;
  loading?: boolean;
  error?: ApiError | null;
  onRetry?: () => void;
  /** The backend can't provide this yet; explains why instead of drawing zeros. */
  unavailableReason?: string;
  /** Loaded, but nothing happened in the period. */
  emptyMessage?: string | null;
  /** Height of the plot area in px. */
  height?: number;
  className?: string;
  children?: ReactNode;
}

/** The frame for every chart: title, legend, chart/table switch and every state. */
export function ChartCard({
  title,
  description,
  legend,
  table,
  loading,
  error,
  onRetry,
  unavailableReason,
  emptyMessage,
  height = 260,
  className,
  children,
}: ChartCardProps) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const titleId = useId();
  const showSwitch = Boolean(table) && !loading && !error && !unavailableReason && !emptyMessage;

  let body: ReactNode;
  if (unavailableReason) {
    body = <EmptyState title="Not available yet" message={unavailableReason} icon={<BarChart3 />} />;
  } else if (error) {
    body = <ErrorState title="This chart couldn’t load" message={error.message} onRetry={onRetry} />;
  } else if (loading) {
    body = (
      <div style={{ height }} className="flex items-end gap-2 pt-6" aria-hidden="true">
        {[40, 65, 30, 80, 55, 70, 45, 90, 60, 35, 75, 50].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-t-md rounded-b-none" style={{ height: `${h}%` }} />
        ))}
      </div>
    );
  } else if (emptyMessage) {
    body = <EmptyState title="Nothing in this period" message={emptyMessage} icon={<BarChart3 />} />;
  } else if (view === 'table' && table) {
    body = (
      <div className="max-h-80 overflow-auto rounded-xl ring-1 ring-line">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="sticky top-0 bg-surface-sunken">
            <tr>
              {table.columns.map((c, i) => (
                <th key={c} scope="col" className={cn('px-3 py-2 text-xs font-bold tracking-wide text-ink-secondary uppercase', i > 0 && 'text-right')}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, r) => (
              <tr key={r} className="border-t border-line">
                {row.map((cell, i) => (
                  <td key={i} className={cn('px-3 py-2 text-ink', i > 0 && 'text-right')}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else {
    body = (
      <div style={{ height }} role="img" aria-labelledby={titleId}>
        {children}
      </div>
    );
  }

  return (
    <Card className={cn('flex flex-col', className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-bold text-ink">
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-sm text-ink-secondary">{description}</p> : null}
        </div>
        {showSwitch ? (
          <div role="group" aria-label={`${title}: view`} className="flex rounded-lg bg-surface-sunken p-0.5 ring-1 ring-line">
            {(['chart', 'table'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  'focus-ring flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold capitalize',
                  view === v ? 'bg-surface text-primary shadow-sm' : 'text-ink-secondary hover:text-primary',
                )}>
                {v === 'chart' ? <BarChart3 aria-hidden="true" className="size-3.5" /> : <Table2 aria-hidden="true" className="size-3.5" />}
                {v}
              </button>
            ))}
          </div>
        ) : null}
      </header>
      {legend && legend.length > 1 && view === 'chart' && !unavailableReason && !error && !emptyMessage ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-3 text-sm text-ink-secondary">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex-1 px-5 pt-3 pb-5">{body}</div>
    </Card>
  );
}

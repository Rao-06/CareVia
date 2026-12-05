import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

import { EmptyState } from '@/components/feedback/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/utils/cn';

export type SortDirection = 'asc' | 'desc';
export interface SortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export interface Column<Row, K extends string = string> {
  /** Unique id; also the sort key sent to the backend when sortable. */
  key: K;
  header: string;
  cell: (row: Row) => ReactNode;
  sortable?: boolean;
  align?: 'left' | 'right';
  /** Tailwind width/visibility classes, e.g. "w-40" or "hidden lg:table-cell". */
  className?: string;
}

export interface DataTableProps<Row, K extends string = string> {
  columns: Column<Row, K>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  /** Read out by screen readers, e.g. "Users". */
  caption: string;
  sort?: SortState<K> | null;
  onSortChange?: (sort: SortState<K>) => void;
  /** Shows placeholder rows. Keeps the previous rows' layout stable. */
  loading?: boolean;
  /** Shown when there are no rows and nothing is loading. */
  empty?: ReactNode;
  /** Makes a whole row open something (e.g. the user details page). */
  onRowClick?: (row: Row) => void;
}

/**
 * The admin table. Sorting is controlled (the page decides, usually by asking
 * the backend), so sorting and paging work across all records, not just the
 * ones on screen.
 */
export function DataTable<Row, K extends string = string>({
  columns,
  rows,
  getRowId,
  caption,
  sort,
  onSortChange,
  loading = false,
  empty,
  onRowClick,
}: DataTableProps<Row, K>) {
  function toggle(key: K) {
    if (!onSortChange) return;
    const direction: SortDirection = sort?.key === key && sort.direction === 'asc' ? 'desc' : 'asc';
    onSortChange({ key, direction });
  }

  const showEmpty = !loading && rows.length === 0;

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => {
              const active = sort?.key === col.key;
              const ariaSort = active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : col.sortable ? 'none' : undefined;
              const SortIcon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    'border-b border-line bg-surface-sunken px-4 py-3 text-xs font-bold tracking-wide text-ink-secondary uppercase first:rounded-tl-card last:rounded-tr-card',
                    col.align === 'right' && 'text-right',
                    col.className,
                  )}>
                  {col.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() => toggle(col.key)}
                      className={cn(
                        'focus-ring -mx-1 inline-flex items-center gap-1 rounded px-1 uppercase hover:text-primary',
                        active && 'text-primary',
                      )}>
                      {col.header}
                      <SortIcon aria-hidden="true" className={cn('size-3.5', !active && 'opacity-50')} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody aria-busy={loading || undefined}>
          {loading
            ? Array.from({ length: Math.max(rows.length, 5) }, (_, i) => (
                <tr key={`loading-${i}`}>
                  {columns.map((col) => (
                    <td key={col.key} className={cn('border-b border-line px-4 py-4', col.className)}>
                      <Skeleton className={cn('h-4', col.align === 'right' ? 'ml-auto w-16' : 'w-3/4')} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('transition-colors hover:bg-mint/60', onRowClick && 'cursor-pointer')}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn('border-b border-line px-4 py-3 text-ink', col.align === 'right' && 'text-right', col.className)}>
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
      {loading ? <span className="sr-only" role="status">Loading {caption.toLowerCase()}…</span> : null}
      {showEmpty ? empty ?? <EmptyState title="Nothing to show" message="There are no records for these filters." /> : null}
    </div>
  );
}

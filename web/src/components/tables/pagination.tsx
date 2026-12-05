import { ChevronLeft, ChevronRight } from 'lucide-react';

import { IconButton } from '@/components/ui/button';
import { formatNumber } from '@/utils/format';

export const PAGE_SIZES = [10, 20, 50, 100] as const;

export interface PaginationProps {
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  disabled?: boolean;
}

/** "Showing 21–40 of 134", rows-per-page and previous/next. */
export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, disabled }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-ink-secondary">
      <p aria-live="polite">
        Showing <strong className="font-semibold text-ink">{formatNumber(first)}–{formatNumber(last)}</strong> of{' '}
        <strong className="font-semibold text-ink">{formatNumber(total)}</strong>
      </p>
      <div className="flex items-center gap-4">
        {onPageSizeChange ? (
          <label className="flex items-center gap-2">
            Rows per page
            <select
              value={pageSize}
              disabled={disabled}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="focus-ring h-9 cursor-pointer rounded-lg bg-surface px-2 text-ink ring-1 ring-line-strong">
              {[...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b).map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            variant="secondary"
            label="Previous page"
            icon={<ChevronLeft />}
            disabled={disabled || page <= 1}
            onClick={() => onPageChange(page - 1)}
          />
          <span className="min-w-20 text-center">
            Page {page} of {pageCount}
          </span>
          <IconButton
            size="sm"
            variant="secondary"
            label="Next page"
            icon={<ChevronRight />}
            disabled={disabled || page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          />
        </div>
      </div>
    </nav>
  );
}

import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

import { cn } from '@/utils/cn';
import { formatNumber, formatPercent } from '@/utils/format';

import { Skeleton } from './skeleton';

export interface StatCardProps {
  label: string;
  /** null means the backend has no data for this figure: shown as unavailable, never as 0. */
  value: number | null;
  /** Turns the number into text, e.g. money. Defaults to a grouped number. */
  format?: (value: number) => string;
  icon?: ReactNode;
  /**
   * Change against the previous period as a ratio (0.12 = +12%).
   * `upIsGood` decides the colour: more deactivated accounts is not good news.
   */
  change?: { ratio: number; upIsGood?: boolean } | null;
  /** Short context under the value, e.g. "vs previous 30 days". */
  caption?: string;
  /** Why the value is unavailable, e.g. "No verified payment records yet". */
  unavailableReason?: string;
  loading?: boolean;
  /** Labels figures that come from demo data, so they can't be mistaken for real ones. */
  demo?: boolean;
}

/** A single headline number. Used on the dashboard, sales and caregiver pages. */
export function StatCard({ label, value, format, icon, change, caption, unavailableReason, loading, demo }: StatCardProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-card bg-surface p-5 shadow-card ring-1 ring-line">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-ink-secondary">{label}</p>
        {icon ? (
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint text-emerald [&_svg]:size-[18px]">
            {icon}
          </span>
        ) : null}
      </div>

      {loading ? (
        <>
          <Skeleton className="h-8 w-24" />
          <span className="sr-only">Loading {label}</span>
        </>
      ) : value === null ? (
        <div>
          <p className="text-lg font-bold text-ink-muted">Not available</p>
          {unavailableReason ? <p className="mt-0.5 text-xs text-ink-secondary">{unavailableReason}</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
          <p className="text-[1.75rem] leading-none font-extrabold tracking-tight text-ink">{format ? format(value) : formatNumber(value)}</p>
          {change ? <ChangeChip {...change} /> : null}
        </div>
      )}

      {!loading && (caption || demo) ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          {demo ? <span className="rounded bg-warning-soft px-1.5 py-0.5 font-bold tracking-wide text-warning uppercase">Demo data</span> : null}
          {caption}
        </p>
      ) : null}
    </div>
  );
}

function ChangeChip({ ratio, upIsGood = true }: { ratio: number; upIsGood?: boolean }) {
  const flat = Math.abs(ratio) < 0.0005;
  const good = flat ? null : ratio > 0 === upIsGood;
  const Icon = flat ? Minus : ratio > 0 ? ArrowUpRight : ArrowDownRight;
  const direction = flat ? 'No change' : ratio > 0 ? 'Up' : 'Down';
  return (
    <span
      className={cn(
        'mb-0.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-bold',
        good === null && 'bg-surface-sunken text-ink-secondary',
        good === true && 'bg-success-soft text-success',
        good === false && 'bg-danger-soft text-danger',
      )}>
      <Icon aria-hidden="true" className="size-3.5" />
      <span className="sr-only">{direction} </span>
      {flat ? '0%' : formatPercent(Math.abs(ratio))}
    </span>
  );
}

import { useEffect, useState } from 'react';
import { CalendarRange } from 'lucide-react';

import { Button, Select } from '@/components/ui';
import { DATE_RANGE_PRESETS, formatRangeLabel, todayIso, validateRange, type DateRange, type DateRangePreset } from '@/utils/date-range';

export interface DateRangeFilterProps {
  preset: DateRangePreset;
  range: DateRange;
  onPreset: (preset: Exclude<DateRangePreset, 'custom'>) => void;
  onCustom: (range: DateRange) => void;
}

/** The global date filter: a preset list, and start/end dates for a custom range. */
export function DateRangeFilter({ preset, range, onPreset, onCustom }: DateRangeFilterProps) {
  const [mode, setMode] = useState<DateRangePreset>(preset);
  const [draft, setDraft] = useState<DateRange>(range);
  const [error, setError] = useState<string | null>(null);
  const today = todayIso();

  // Follow the address when it changes (back/forward, a shared link).
  useEffect(() => {
    setMode(preset);
    setDraft(range);
  }, [preset, range]);

  function choose(value: DateRangePreset) {
    setError(null);
    setMode(value);
    if (value !== 'custom') onPreset(value);
  }

  function apply() {
    const problem = validateRange(draft, today);
    setError(problem);
    if (!problem) onCustom(draft);
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="hidden items-center gap-1.5 text-sm text-ink-secondary md:inline-flex">
          <CalendarRange aria-hidden="true" className="size-4 text-ink-muted" />
          {formatRangeLabel(range)}
        </span>
        <Select aria-label="Date range" value={mode} onChange={(e) => choose(e.target.value as DateRangePreset)} className="h-10 w-44">
          {DATE_RANGE_PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
      </div>
      {mode === 'custom' ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-sm text-ink-secondary">
            From
            <input
              type="date"
              value={draft.from}
              max={today}
              onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              aria-invalid={error ? true : undefined}
              className="focus-ring h-10 rounded-control bg-surface px-2 text-sm text-ink ring-1 ring-line-strong"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-ink-secondary">
            To
            <input
              type="date"
              value={draft.to}
              max={today}
              onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              aria-invalid={error ? true : undefined}
              className="focus-ring h-10 rounded-control bg-surface px-2 text-sm text-ink ring-1 ring-line-strong"
            />
          </label>
          <Button size="sm" onClick={apply} className="h-10">
            Apply
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

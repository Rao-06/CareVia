import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { preferredRange } from '@/features/preferences/preferences';

import {
  clampToToday,
  DATE_RANGE_PRESETS,
  resolvePreset,
  todayIso,
  validateRange,
  type DateRange,
  type DateRangePreset,
} from '@/utils/date-range';

const PRESETS = new Set(DATE_RANGE_PRESETS.map((p) => p.value));

/**
 * The page's date range, kept in the address (?range=last30, or
 * ?range=custom&from=…&to=…), so it survives a reload and can be shared.
 * An invalid or missing value falls back to the admin's default range
 * (Settings → Dashboard preferences), or else to `fallback`.
 */
export function useDateRangeParam(pageFallback: Exclude<DateRangePreset, 'custom'> = 'last30') {
  const [params, setParams] = useSearchParams();
  // Read once per page visit: a preference changed in Settings applies on the next visit.
  const [fallback] = useState(() => preferredRange() ?? pageFallback);
  const raw = params.get('range');
  const today = todayIso();

  const { preset, range } = useMemo((): { preset: DateRangePreset; range: DateRange } => {
    if (raw === 'custom') {
      const custom = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
      if (!validateRange(custom, today)) return { preset: 'custom', range: clampToToday(custom, today) };
    } else if (raw && PRESETS.has(raw as DateRangePreset)) {
      return { preset: raw as DateRangePreset, range: resolvePreset(raw as DateRangePreset, today)! };
    }
    return { preset: fallback, range: resolvePreset(fallback, today)! };
  }, [raw, params, today, fallback]);

  const setPreset = useCallback(
    (next: Exclude<DateRangePreset, 'custom'>) =>
      setParams(
        (p) => {
          p.set('range', next);
          p.delete('from');
          p.delete('to');
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );

  const setCustom = useCallback(
    (next: DateRange) =>
      setParams(
        (p) => {
          p.set('range', 'custom');
          p.set('from', next.from);
          p.set('to', next.to);
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );

  return { preset, range, setPreset, setCustom };
}

/** The administrator's time zone, sent to the backend so "today" means their today. */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

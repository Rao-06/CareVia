import { formatTimeOfDay, normaliseTimes } from '@/utils/time';

import { DAY_PERIODS, type DayPeriod, type DayPeriodConfig } from '../constants';
import { describeTimes } from './describe-schedule';

/** Which part of the day a 'HH:mm' time belongs to. Before the first part counts as the last (Night). */
export function periodOf(time: string, periods: readonly DayPeriodConfig[] = DAY_PERIODS): DayPeriod {
  let found = periods[periods.length - 1]!.key;
  for (const p of periods) if (time >= p.from) found = p.key;
  return found;
}

/** "5:00 AM – 12:00 PM" for a part of the day. */
export function periodRange(key: DayPeriod, periods: readonly DayPeriodConfig[] = DAY_PERIODS): string {
  const index = periods.findIndex((p) => p.key === key);
  const next = periods[(index + 1) % periods.length]!;
  return `${formatTimeOfDay(periods[index]!.from)} – ${formatTimeOfDay(next.from)}`;
}

export interface PeriodTimes {
  period: DayPeriodConfig;
  /** Chosen times in this part of the day, earliest first (Night: evening times before after-midnight ones). */
  times: string[];
}

/** The chosen times grouped by part of the day, in day order. Every part is listed, even when empty. */
export function groupByPeriod(times: string[], periods: readonly DayPeriodConfig[] = DAY_PERIODS): PeriodTimes[] {
  const last = periods[periods.length - 1]!;
  return periods.map((period) => {
    const mine = normaliseTimes(times.filter((t) => periodOf(t, periods) === period.key));
    // Night runs past midnight: 9 PM, 11 PM, then 1 AM.
    const ordered =
      period.key === last.key ? [...mine.filter((t) => t >= last.from), ...mine.filter((t) => t < last.from)] : mine;
    return { period, times: ordered };
  });
}

/** Adds or removes one time. Adding past `max` times is refused (the list comes back unchanged). */
export function toggleTime(times: string[], time: string, max: number): string[] {
  if (times.includes(time)) return times.filter((t) => t !== time);
  if (times.length >= max) return times;
  return normaliseTimes([...times, time]);
}

/** Changes one time to another; a duplicate simply merges. */
export function replaceTime(times: string[], from: string, to: string): string[] {
  return normaliseTimes(times.map((t) => (t === from ? to : t)));
}

/** Summary lines such as { label: 'Morning', times: '7:00 AM and 8:00 AM' }, only for parts with times. */
export function describeTimesByPeriod(
  times: string[],
  periods: readonly DayPeriodConfig[] = DAY_PERIODS,
): { key: DayPeriod; label: string; icon: DayPeriodConfig['icon']; times: string }[] {
  return groupByPeriod(times, periods)
    .filter((g) => g.times.length > 0)
    .map(({ period, times: mine }) => ({
      key: period.key,
      label: period.label,
      icon: period.icon,
      times: describeTimes(mine),
    }));
}

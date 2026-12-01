import { formatLongDate, formatTime, toIsoDate } from '@/utils/date';
import { formatTimeOfDay } from '@/utils/time';

import { WEEKDAY_LONG, WEEKDAY_ORDER } from '../constants';
import type { MedicationSchedule } from '../types';

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** "Every day", "Mondays and Thursdays", "Every 3 days". */
export function describeFrequency(schedule: Pick<MedicationSchedule, 'frequency'>): string {
  const { frequency } = schedule;
  switch (frequency.kind) {
    case 'daily':
      return 'Every day';
    case 'weekdays': {
      if (frequency.days.length === 7) return 'Every day';
      const ordered = WEEKDAY_ORDER.filter((d) => frequency.days.includes(d)).map((d) => `${WEEKDAY_LONG[d]}s`);
      return joinWithAnd(ordered);
    }
    case 'interval':
      return `Every ${frequency.everyDays} days`;
  }
}

/** "8:00 AM and 8:00 PM". */
export function describeTimes(times: string[]): string {
  return joinWithAnd(times.map(formatTimeOfDay));
}

/** One-line summary for lists, e.g. "Every day · 8:00 AM and 8:00 PM". */
export function describeSchedule(schedule: MedicationSchedule): string {
  if (schedule.type === 'as_needed') return 'Only when needed';
  return `${describeFrequency(schedule)} · ${describeTimes(schedule.times)}`;
}

export function describeDateRange(schedule: Pick<MedicationSchedule, 'startDate' | 'endDate'>): string {
  const from = `From ${formatLongDate(schedule.startDate)}`;
  return schedule.endDate ? `${from} until ${formatLongDate(schedule.endDate)}` : `${from}, ongoing`;
}

export function describeDueWindow(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

/** "Today, 8:00 PM", "Tomorrow, 8:00 AM", "Thursday 4 December, 8:00 AM". */
export function describeUpcoming(at: Date, now: Date): string {
  const day = toIsoDate(at);
  const today = toIsoDate(now);
  const tomorrow = toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const label = day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : formatLongDate(day);
  return `${label}, ${formatTime(at)}`;
}

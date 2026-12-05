import type { HistoryEntry } from '@/features/history/types';
import type { Medicine } from '@/features/medicines/types';
import { fromIsoDate, toIsoDate } from '@/utils/date';

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86_400_000;

export interface WeekDay {
  /** 'YYYY-MM-DD' (local). */
  day: string;
  /** Short weekday, e.g. "Mon". */
  label: string;
  isToday: boolean;
  taken: number;
  skipped: number;
  missed: number;
  /** Today only: the window is still open, so not counted yet. */
  due: number;
  /** taken + skipped + missed. */
  counted: number;
}

export interface WeekSummary {
  /** Oldest first, ending today. */
  days: WeekDay[];
  taken: number;
  skipped: number;
  missed: number;
  counted: number;
  /** taken / counted, or null when nothing has been counted yet. */
  takenShare: number | null;
  /**
   * Days in a row, up to and including yesterday, where every counted dose
   * was taken. Days with nothing planned are passed over; today is not
   * included because it is not over yet.
   */
  streak: number;
}

/**
 * The last `days` calendar days (counting today) of dose history, for the
 * Home chart. Built from the same entries as the History screen, so "taken"
 * still means somebody marked it as taken, never just that a reminder went off.
 */
export function summariseWeek(entries: HistoryEntry[], now: Date, days = 7): WeekSummary {
  const today = toIsoDate(now);
  const list: WeekDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const day = toIsoDate(date);
    list.push({ day, label: WEEKDAY[date.getDay()], isToday: day === today, taken: 0, skipped: 0, missed: 0, due: 0, counted: 0 });
  }
  const byDay = new Map(list.map((d) => [d.day, d]));
  for (const entry of entries) {
    const d = byDay.get(entry.day);
    if (!d) continue;
    d[entry.status]++;
    if (entry.status !== 'due') d.counted++;
  }

  let taken = 0;
  let skipped = 0;
  let missed = 0;
  for (const d of list) {
    taken += d.taken;
    skipped += d.skipped;
    missed += d.missed;
  }
  const counted = taken + skipped + missed;

  let streak = 0;
  for (let i = list.length - 2; i >= 0; i--) {
    const d = list[i];
    if (d.counted === 0) continue;
    if (d.taken !== d.counted) break;
    streak++;
  }

  return { days: list, taken, skipped, missed, counted, takenShare: counted === 0 ? null : taken / counted, streak };
}

export interface EndingMedicine {
  medicine: Pick<Medicine, 'id' | 'name' | 'strength'>;
  /** 0 = ends today. */
  daysLeft: number;
}

/** Medicines being taken whose course ends within `withinDays` (today included), soonest first. */
export function medicinesEndingSoon(medicines: Medicine[], now: Date, withinDays = 7): EndingMedicine[] {
  const today = fromIsoDate(toIsoDate(now)).getTime();
  return medicines
    .filter((m): m is Medicine & { endDate: string } => m.status === 'active' && m.endDate !== null)
    .map((medicine) => ({ medicine, daysLeft: Math.round((fromIsoDate(medicine.endDate).getTime() - today) / DAY_MS) }))
    .filter((m) => m.daysLeft >= 0 && m.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.medicine.name.localeCompare(b.medicine.name));
}

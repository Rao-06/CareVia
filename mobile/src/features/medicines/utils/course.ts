import { formatLongDate, fromIsoDate, toIsoDate } from '@/utils/date';

import type { Medicine } from '../types';

/**
 * Where a medicine is in its course, from the dates the patient entered.
 *
 * - stopped: marked as stopped by the patient.
 * - upcoming: the start date is still ahead.
 * - in_progress: today is between the start and end dates.
 * - ongoing: no end date.
 * - ended: the end date has passed, but it is still marked as taking. Carevia
 *   never stops a medicine by itself; the patient decides.
 */
export type CoursePhase = 'stopped' | 'upcoming' | 'in_progress' | 'ongoing' | 'ended';

export interface MedicineCourse {
  phase: CoursePhase;
  /** Short label for a chip, e.g. "Day 3 of 7". */
  label: string;
  /** One line of detail, e.g. "4 days left · ends 9 December 2026". */
  detail: string | null;
  /** Course length when both dates are set (both days counted). */
  totalDays: number | null;
  daysLeft: number | null;
}

const DAY_MS = 86_400_000;

/** Whole days from one 'YYYY-MM-DD' to another (round: safe across clock changes). */
export function daysBetween(from: string, to: string): number {
  return Math.round((fromIsoDate(to).getTime() - fromIsoDate(from).getTime()) / DAY_MS);
}

/** The course length counting both the first and last day, e.g. 3 to 9 December is 7 days. */
export function courseLength(start: string, end: string): number {
  return daysBetween(start, end) + 1;
}

/** End date for a course of `days` days starting on `start` (both days counted). */
export function endDateFor(start: string, days: number): string {
  const d = fromIsoDate(start);
  d.setDate(d.getDate() + days - 1);
  return toIsoDate(d);
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function medicineCourse(m: Pick<Medicine, 'status' | 'startDate' | 'endDate'>, today: string): MedicineCourse {
  const { startDate: start, endDate: end } = m;
  const totalDays = start && end ? courseLength(start, end) : null;
  const length = totalDays ? `${days(totalDays)} course` : null;

  if (m.status === 'stopped') {
    return { phase: 'stopped', label: 'Stopped', detail: 'Kept here for your records.', totalDays, daysLeft: null };
  }
  if (start && daysBetween(today, start) > 0) {
    const wait = daysBetween(today, start);
    return {
      phase: 'upcoming',
      label: wait === 1 ? 'Starts tomorrow' : `Starts in ${days(wait)}`,
      detail: [`Starts ${formatLongDate(start)}`, length].filter(Boolean).join(' · '),
      totalDays,
      daysLeft: null,
    };
  }
  if (end && daysBetween(today, end) < 0) {
    return {
      phase: 'ended',
      label: 'Course ended',
      detail: `Ended ${formatLongDate(end)}. Mark it as stopped if you have finished it.`,
      totalDays,
      daysLeft: 0,
    };
  }
  if (end) {
    const left = daysBetween(today, end);
    const leftText = left === 0 ? 'Last day today' : `${days(left)} left`;
    return {
      phase: 'in_progress',
      label: start && totalDays ? `Day ${daysBetween(start, today) + 1} of ${totalDays}` : `Ends ${formatLongDate(end)}`,
      detail: left === 0 ? leftText : `${leftText} · ends ${formatLongDate(end)}`,
      totalDays,
      daysLeft: left,
    };
  }
  return {
    phase: 'ongoing',
    label: 'Ongoing',
    detail: start ? `Since ${formatLongDate(start)} · no end date` : 'No end date',
    totalDays: null,
    daysLeft: null,
  };
}

/** Quick course lengths. Shortcuts only: any number of days, or any end date, can be chosen. */
export const COURSE_LENGTH_PRESETS = [5, 7, 10, 14, 30] as const;
export const MAX_COURSE_DAYS = 730;

/** A typed number of days, or null if it is not a whole number from 1 to MAX_COURSE_DAYS. */
export function parseCourseDays(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 1 && n <= MAX_COURSE_DAYS ? n : null;
}

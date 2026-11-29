import type { DoseStatus } from '@/theme';
import type { ScheduledDose } from '@/types/dose';

import { getDoseStatus } from './dose-status';

export interface DoseWithStatus {
  dose: ScheduledDose;
  status: DoseStatus;
}

export interface DailySummary {
  /** Every dose scheduled for the day. Always equals the sum of the five counts below. */
  total: number;
  taken: number;
  skipped: number;
  missed: number;
  due: number;
  upcoming: number;
  /** taken / total, or 0 when nothing is scheduled. Upcoming doses never count as done or missed. */
  progress: number;
  /** All doses sorted by time, each with its current status. */
  schedule: DoseWithStatus[];
  /** The dose to take next: the earliest 'due' dose, otherwise the earliest 'upcoming' one. */
  nextDose: DoseWithStatus | null;
}

export function summariseDay(doses: ScheduledDose[], now: Date): DailySummary {
  const schedule = [...doses]
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    .map((dose) => ({ dose, status: getDoseStatus(dose, now) }));

  const count = (status: DoseStatus) => schedule.filter((d) => d.status === status).length;
  const total = schedule.length;
  const taken = count('taken');

  const nextDose = schedule.find((d) => d.status === 'due') ?? schedule.find((d) => d.status === 'upcoming') ?? null;

  return {
    total,
    taken,
    skipped: count('skipped'),
    missed: count('missed'),
    due: count('due'),
    upcoming: count('upcoming'),
    progress: total === 0 ? 0 : taken / total,
    schedule,
    nextDose,
  };
}

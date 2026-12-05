import { DAY_PERIODS, type DayPeriodConfig } from '@/features/schedules/constants';
import { periodOf } from '@/features/schedules/logic/time-of-day';
import { toTimeOfDay } from '@/utils/time';

import type { DoseWithStatus } from './daily-summary';

export interface PeriodDoses {
  period: DayPeriodConfig;
  /** Today's doses in this part of the day, in time order. */
  doses: DoseWithStatus[];
  taken: number;
}

/** Today's doses split into Morning, Afternoon, Evening and Night (every part listed, even when empty). */
export function todayByPeriod(schedule: DoseWithStatus[]): PeriodDoses[] {
  return DAY_PERIODS.map((period) => {
    const doses = schedule.filter((d) => periodOf(toTimeOfDay(new Date(d.dose.scheduledAt))) === period.key);
    return { period, doses, taken: doses.filter((d) => d.status === 'taken').length };
  });
}

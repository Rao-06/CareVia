import type { Medicine } from '@/features/medicines/types';
import type { DoseRecord, ScheduledDose } from '@/types/dose';
import { fromIsoDate, toIsoDate } from '@/utils/date';
import { parseTimeOfDay } from '@/utils/time';

import type { MedicationSchedule, Weekday } from '../types';

const DAY_MS = 86_400_000;

/** Whole calendar days from a to b ('YYYY-MM-DD'). Rounded so daylight-saving shifts do not matter. */
export function daysBetween(a: string, b: string): number {
  return Math.round((fromIsoDate(b).getTime() - fromIsoDate(a).getTime()) / DAY_MS);
}

/** Whether a fixed schedule has doses on the given calendar day. */
export function occursOn(
  schedule: Pick<MedicationSchedule, 'type' | 'frequency' | 'startDate' | 'endDate'>,
  isoDay: string,
): boolean {
  if (schedule.type !== 'fixed') return false;
  if (isoDay < schedule.startDate) return false;
  if (schedule.endDate && isoDay > schedule.endDate) return false;

  const { frequency } = schedule;
  switch (frequency.kind) {
    case 'daily':
      return true;
    case 'weekdays':
      return frequency.days.includes(fromIsoDate(isoDay).getDay() as Weekday);
    case 'interval':
      return daysBetween(schedule.startDate, isoDay) % frequency.everyDays === 0;
  }
}

export function doseIdFor(scheduleId: string, isoDay: string, time: string): string {
  return `${scheduleId}@${isoDay}T${time}`;
}

/**
 * All planned doses for one calendar day, sorted by time.
 *
 * Rules:
 * - Only fixed schedules of medicines that are currently active.
 * - A dose planned before the schedule's `activeFrom`, or before the medicine
 *   was last marked as taking again (`activeSince`), is left out — unless it
 *   was already recorded — so new or changed schedules and stopped periods
 *   never create "missed" doses in the past.
 * - The record (taken / skipped) only ever comes from the patient's own log.
 */
export function dosesForDay(
  day: Date,
  schedules: MedicationSchedule[],
  medicinesById: Map<string, Medicine>,
  records: Map<string, DoseRecord>,
): ScheduledDose[] {
  const isoDay = toIsoDate(day);
  const doses: ScheduledDose[] = [];

  for (const schedule of schedules) {
    const medicine = medicinesById.get(schedule.medicineId);
    if (!medicine || medicine.status !== 'active' || !occursOn(schedule, isoDay)) continue;
    const activeFrom = Math.max(new Date(schedule.activeFrom).getTime(), new Date(medicine.activeSince).getTime());

    for (const time of schedule.times) {
      const { hours, minutes } = parseTimeOfDay(time);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, 0, 0);
      const id = doseIdFor(schedule.id, isoDay, time);
      const record = records.get(id) ?? null;
      if (!record && at.getTime() < activeFrom) continue;

      doses.push({
        id,
        medicineId: medicine.id,
        scheduleId: schedule.id,
        medicineName: medicine.name,
        strength: medicine.strength,
        doseAmount: medicine.doseAmount,
        instructions: medicine.instructions,
        scheduledAt: at.toISOString(),
        dueWindowMinutes: schedule.dueWindowMinutes,
        record,
      });
    }
  }

  return doses.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

/**
 * The next `count` planned times of one schedule from `now` (for previews such
 * as "Next doses: Today 8:00 PM, Tomorrow 8:00 AM"). Looks ahead up to 400 days.
 */
export function nextDoseTimes(
  schedule: Pick<MedicationSchedule, 'type' | 'frequency' | 'startDate' | 'endDate' | 'times'>,
  now: Date,
  count: number,
): Date[] {
  const result: Date[] = [];
  if (schedule.type !== 'fixed' || schedule.times.length === 0) return result;

  for (let offset = 0; offset < 400 && result.length < count; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (!occursOn(schedule, toIsoDate(day))) continue;
    for (const time of schedule.times) {
      const { hours, minutes } = parseTimeOfDay(time);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
      if (at.getTime() >= now.getTime()) result.push(at);
      if (result.length >= count) break;
    }
  }
  return result;
}

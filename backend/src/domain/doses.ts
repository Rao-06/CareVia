/**
 * Server copy of the app's dose rules (mobile: schedules/logic/generate-doses.ts
 * and dashboard/logic/dose-status.ts). The server needs them to check what a
 * caregiver may mark; the rules must stay identical to the app's.
 *
 * - Only fixed schedules of active medicines produce planned doses.
 * - A dose planned before the schedule's activeFrom or the medicine's
 *   activeSince is left out unless it was recorded, so nothing is ever
 *   "missed" before it was planned.
 * - Status: a record always wins; before the time → upcoming; within the
 *   window → due; after it → missed. A reminder never counts as taken.
 */
import type { DoseRecord, Medicine, Schedule, ScheduledDose } from './types.js';
import { daysBetween, weekdayOf, zonedDateTime } from './zoned-time.js';

export type DoseStatus = 'upcoming' | 'due' | 'taken' | 'skipped' | 'missed';

export function occursOn(schedule: Pick<Schedule, 'type' | 'frequency' | 'startDate' | 'endDate'>, isoDay: string): boolean {
  if (schedule.type !== 'fixed') return false;
  if (isoDay < schedule.startDate) return false;
  if (schedule.endDate && isoDay > schedule.endDate) return false;
  const f = schedule.frequency;
  switch (f.kind) {
    case 'daily':
      return true;
    case 'weekdays':
      return f.days.includes(weekdayOf(isoDay));
    case 'interval':
      return daysBetween(schedule.startDate, isoDay) % f.everyDays === 0;
  }
}

export const doseIdFor = (scheduleId: string, isoDay: string, time: string) => `${scheduleId}@${isoDay}T${time}`;

export function dosesForDay(
  isoDay: string,
  timeZone: string,
  schedules: Schedule[],
  medicinesById: Map<string, Medicine>,
  records: Map<string, DoseRecord>,
): ScheduledDose[] {
  const [y, m, d] = isoDay.split('-').map(Number);
  const doses: ScheduledDose[] = [];
  for (const schedule of schedules) {
    const medicine = medicinesById.get(schedule.medicineId);
    if (!medicine || medicine.status !== 'active' || !occursOn(schedule, isoDay)) continue;
    const from = Math.max(new Date(schedule.activeFrom).getTime(), new Date(medicine.activeSince).getTime());
    for (const time of schedule.times) {
      const [hh, mm] = time.split(':').map(Number);
      const at = zonedDateTime(y!, m!, d!, hh!, mm!, timeZone);
      const id = doseIdFor(schedule.id, isoDay, time);
      const record = records.get(id) ?? null;
      if (!record && at.getTime() < from) continue;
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

export function doseStatus(dose: ScheduledDose, now: Date): DoseStatus {
  if (dose.record) return dose.record.action;
  const at = new Date(dose.scheduledAt).getTime();
  if (now.getTime() < at) return 'upcoming';
  if (now.getTime() < at + dose.dueWindowMinutes * 60_000) return 'due';
  return 'missed';
}

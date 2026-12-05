import { getDoseStatus } from '@/features/dashboard/logic/dose-status';
import type { Medicine } from '@/features/medicines/types';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import type { DoseLogEntry, MedicationSchedule } from '@/features/schedules/types';
import type { DoseRecord, ScheduledDose } from '@/types/dose';
import { fromIsoDate, toIsoDate } from '@/utils/date';

import type { HistoryCounts, HistoryDay, HistoryEntry, MedicineBreakdown } from '../types';

import { lastDays, rangeDays, type DateRange } from './date-range';

export type BuildHistoryInput = {
  now: Date;
  schedules: MedicationSchedule[];
  /** All of the patient's medicines, active and stopped. */
  medicines: Medicine[];
  log: DoseLogEntry[];
} & (
  | {
      /** How many calendar days, counting today. */
      days: number;
    }
  | {
      /** Any range of calendar days, both ends included (e.g. "Yesterday" or 1 to 15 December). */
      range: DateRange;
    }
);

const toRecord = (e: DoseLogEntry): DoseRecord => ({
  action: e.action,
  recordedAt: e.recordedAt,
  recordedBy: e.recordedBy,
});

/** The first calendar day of the period (local midnight). */
export function periodStart(now: Date, days: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

/**
 * Every past dose in the period (never later than `now`), newest first.
 *
 * 1. Planned doses come from the current schedules of active medicines, using
 *    the same rules as the dashboard (Module 6): nothing before the schedule's
 *    `activeFrom` or the medicine's `activeSince` is counted as missed.
 *    Upcoming doses are left out.
 * 2. Every taken / skipped record in the period is always shown — also when
 *    the schedule changed, the medicine was stopped, or it was deleted.
 *
 * So a dose is only ever "missed" when Carevia is sure it was planned and
 * nothing was marked. Unrecorded doses of medicines that are stopped now are
 * not shown, because Carevia does not know exactly when they were stopped.
 */
export function buildHistory(input: BuildHistoryInput): HistoryEntry[] {
  const { now, schedules, medicines, log } = input;
  const range = 'range' in input ? input.range : lastDays(now, input.days);
  const days = rangeDays(range);
  const first = fromIsoDate(range.from);
  const firstIso = range.from;
  const activeById = new Map(medicines.filter((m) => m.status === 'active').map((m) => [m.id, m]));
  const allById = new Map(medicines.map((m) => [m.id, m]));
  const records = new Map(log.map((e) => [e.doseId, toRecord(e)]));

  const entries: HistoryEntry[] = [];
  const seen = new Set<string>();

  for (let offset = 0; offset < days; offset++) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + offset);
    const isoDay = toIsoDate(day);
    for (const dose of dosesForDay(day, schedules, activeById, records)) {
      const status = getDoseStatus(dose, now);
      if (status === 'upcoming') continue;
      seen.add(dose.id);
      entries.push({ dose, status, day: isoDay, medicineRemoved: false });
    }
  }

  for (const e of log) {
    if (seen.has(e.doseId)) continue;
    const at = new Date(e.scheduledAt);
    const isoDay = toIsoDate(at);
    if (isoDay < firstIso || isoDay > range.to || at.getTime() > now.getTime()) continue;
    const medicine = allById.get(e.medicineId);
    const dose: ScheduledDose = {
      id: e.doseId,
      medicineId: e.medicineId,
      scheduleId: e.scheduleId,
      medicineName: medicine?.name ?? e.medicineName,
      strength: medicine ? medicine.strength : e.strength,
      doseAmount: medicine ? medicine.doseAmount : e.doseAmount,
      instructions: medicine?.instructions ?? null,
      scheduledAt: e.scheduledAt,
      dueWindowMinutes: 0,
      record: toRecord(e),
    };
    seen.add(e.doseId);
    entries.push({
      dose,
      status: e.action,
      day: isoDay,
      medicineRemoved: !medicine,
    });
  }

  return entries.sort((a, b) => b.dose.scheduledAt.localeCompare(a.dose.scheduledAt));
}

export function countEntries(entries: HistoryEntry[]): HistoryCounts {
  let taken = 0;
  let skipped = 0;
  let missed = 0;
  let due = 0;
  for (const { status } of entries) {
    if (status === 'taken') taken++;
    else if (status === 'skipped') skipped++;
    else if (status === 'missed') missed++;
    else due++;
  }
  const counted = taken + skipped + missed;
  return {
    taken,
    skipped,
    missed,
    due,
    counted,
    takenShare: counted === 0 ? null : taken / counted,
  };
}

/** Counts per medicine, sorted by name. */
export function breakdownByMedicine(entries: HistoryEntry[]): MedicineBreakdown[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.dose.medicineId);
    if (list) list.push(entry);
    else groups.set(entry.dose.medicineId, [entry]);
  }
  return [...groups.entries()]
    .map(([medicineId, list]) => ({
      medicineId,
      name: list[0].dose.medicineName,
      strength: list[0].dose.strength,
      ...countEntries(list),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Groups entries (already newest first) by calendar day, newest day first. */
export function groupByDay(entries: HistoryEntry[]): HistoryDay[] {
  const days: HistoryDay[] = [];
  for (const entry of entries) {
    const last = days[days.length - 1];
    if (last && last.day === entry.day) last.entries.push(entry);
    else days.push({ day: entry.day, entries: [entry] });
  }
  return days;
}

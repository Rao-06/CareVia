import type { HistoryEntry } from '@/features/history/types';
import type { ScheduledDose } from '@/types/dose';
import { toIsoDate } from '@/utils/date';

import type { DoseWithStatus } from '../logic/daily-summary';

import type { DashboardDataSource } from '../types';

/**
 * ⚠️ DEVELOPMENT SAMPLE DATA — NOT REAL PATIENT INFORMATION.
 *
 * Fictional medicines ("Sample Medicine A", …) used only to preview the
 * dashboard layout during development. The screen shows a "Sample data"
 * banner whenever this source is active. It opens automatically on Home while
 * an account has no medicines, and is never mixed with real records: doses
 * cannot be marked, and the charts built from real records are hidden.
 *
 * Instructions are deliberately generic placeholders: Carevia never invents
 * dosage instructions, and real instructions will always come from the
 * patient's own prescription.
 *
 * Times are set relative to "now" so every status (taken, skipped, missed,
 * due, upcoming) can be seen at any time of day. Doses that would fall on
 * another calendar day are left out.
 */

const MINUTE = 60_000;

const SAMPLE_INSTRUCTIONS = 'Sample text – real instructions come from your prescription';

const SAMPLE_DOSES: {
  name: string;
  strength: string;
  offsetMinutes: number;
  record: 'taken' | 'skipped' | null;
}[] = [
  {
    name: 'Sample Medicine A',
    strength: '500 mg',
    offsetMinutes: -300,
    record: 'taken',
  },
  {
    name: 'Sample Medicine B',
    strength: '10 mg',
    offsetMinutes: -180,
    record: null,
  }, // → missed
  {
    name: 'Sample Medicine C',
    strength: '5 ml',
    offsetMinutes: -120,
    record: 'skipped',
  },
  {
    name: 'Sample Medicine A',
    strength: '500 mg',
    offsetMinutes: -15,
    record: null,
  }, // → due
  {
    name: 'Sample Medicine D',
    strength: '20 mg',
    offsetMinutes: 120,
    record: null,
  }, // → upcoming
  {
    name: 'Sample Medicine B',
    strength: '10 mg',
    offsetMinutes: 300,
    record: null,
  }, // → upcoming
];

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function buildSampleDoses(now: Date): ScheduledDose[] {
  return SAMPLE_DOSES.map((s, index) => {
    const at = new Date(now.getTime() + s.offsetMinutes * MINUTE);
    at.setSeconds(0, 0);
    return {
      id: `sample-dose-${index}`,
      medicineId: `sample-${s.name}`,
      scheduleId: null,
      medicineName: s.name,
      strength: s.strength,
      doseAmount: null,
      instructions: SAMPLE_INSTRUCTIONS,
      scheduledAt: at.toISOString(),
      dueWindowMinutes: 60,
      record: s.record
        ? {
            action: s.record,
            recordedAt: new Date(at.getTime() + 5 * MINUTE).toISOString(),
            recordedBy: { role: 'patient', userId: 'sample', name: 'Sample' },
          }
        : null,
    } satisfies ScheduledDose;
  }).filter((d) => isSameDay(new Date(d.scheduledAt), now));
}

/** The sample medicines' doses on the six days before today: T taken, S skipped, M missed (A, B, C, D). */
const SAMPLE_PAST_DAYS = ['TTTT', 'TMTT', 'TTST', 'TTTT', 'MTTT', 'TTTM'];
const SAMPLE_MEDICINES = [
  { name: 'Sample Medicine A', strength: '500 mg', time: [8, 0] },
  { name: 'Sample Medicine B', strength: '10 mg', time: [13, 0] },
  { name: 'Sample Medicine C', strength: '5 ml', time: [19, 0] },
  { name: 'Sample Medicine D', strength: '20 mg', time: [22, 0] },
] as const;
const STATUS = { T: 'taken', S: 'skipped', M: 'missed' } as const;

/**
 * A made-up week of history for the sample preview's charts: today's sample
 * doses (except upcoming ones) plus six earlier days. Never mixed with real records.
 */
export function buildSampleHistory(now: Date, today: DoseWithStatus[]): HistoryEntry[] {
  const entries: HistoryEntry[] = today
    .filter((d) => d.status !== 'upcoming')
    .map((d) => ({ dose: d.dose, status: d.status as HistoryEntry['status'], day: toIsoDate(now), medicineRemoved: false }));
  SAMPLE_PAST_DAYS.forEach((pattern, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (i + 1));
    SAMPLE_MEDICINES.forEach((m, j) => {
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), m.time[0], m.time[1]);
      const status = STATUS[pattern[j] as keyof typeof STATUS];
      entries.push({
        dose: {
          id: `sample-past-${i}-${j}`,
          medicineId: `sample-${m.name}`,
          scheduleId: null,
          medicineName: m.name,
          strength: m.strength,
          doseAmount: null,
          instructions: SAMPLE_INSTRUCTIONS,
          scheduledAt: at.toISOString(),
          dueWindowMinutes: 60,
          record: null,
        },
        status,
        day: toIsoDate(date),
        medicineRemoved: false,
      });
    });
  });
  return entries;
}

/** A sample course ending soon, for the "Ending soon" card in the preview. */
export const SAMPLE_ENDING = [
  { medicine: { id: 'sample-ending-c', name: 'Sample Medicine C', strength: '5 ml' }, daysLeft: 2 },
];

export const sampleDashboardDataSource: DashboardDataSource = {
  async getToday(_user, day) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return {
      medicineCount: 4,
      scheduledMedicineCount: 4,
      doses: buildSampleDoses(day),
    };
  },
};

import type { ScheduledDose } from '@/types/dose';

import type { DashboardDataSource } from '../types';

/**
 * ⚠️ DEVELOPMENT SAMPLE DATA — NOT REAL PATIENT INFORMATION.
 *
 * Fictional medicines ("Sample Medicine A", …) used only to preview the
 * dashboard layout during development. The screen shows a "Sample data"
 * banner whenever this source is active, and it is only offered in
 * development builds (__DEV__).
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

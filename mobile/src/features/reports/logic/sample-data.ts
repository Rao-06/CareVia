import type { Medicine } from '@/features/medicines/types';
import type { Prescription } from '@/features/prescriptions/types';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import type { DoseLogEntry, MedicationSchedule } from '@/features/schedules/types';
import { toIsoDate } from '@/utils/date';

/**
 * Made-up records for trying the Reports screen in the development preview,
 * where a new account has no history yet. Built in memory for one report and
 * never saved; every report made from it is marked "SAMPLE". Names say
 * "Sample" so they cannot be mistaken for real medicines.
 */
export const SAMPLE_DAYS = 60;

export function sampleRecords(now: Date, userId: string) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - SAMPLE_DAYS);
  const startIso = toIsoDate(start);
  const since = start.toISOString();
  const medicine = (id: string, name: string, strength: string, prescriptionId: string | null): Medicine => ({
    id,
    userId,
    name,
    strength,
    form: 'tablet',
    doseAmount: '1 tablet',
    instructions: null,
    reason: null,
    prescribedBy: null,
    startDate: startIso,
    endDate: null,
    notes: null,
    status: 'active',
    source: prescriptionId ? 'prescription' : 'manual',
    prescriptionId,
    activeSince: since,
    createdAt: since,
    updatedAt: since,
  });
  const medicines = [
    medicine('sample-a', 'Sample medicine A', '500 mg', 'sample-rx'),
    medicine('sample-b', 'Sample medicine B', '10 mg', null),
  ];
  const schedule = (id: string, medicineId: string, times: string[]): MedicationSchedule => ({
    id,
    userId,
    medicineId,
    type: 'fixed',
    times,
    frequency: { kind: 'daily' },
    startDate: startIso,
    endDate: null,
    dueWindowMinutes: 60,
    activeFrom: since,
    createdAt: since,
    updatedAt: since,
  });
  const schedules = [schedule('sample-s-a', 'sample-a', ['08:00', '20:00']), schedule('sample-s-b', 'sample-b', ['09:00'])];

  // A fixed pattern (no randomness): mostly taken, some skipped, some left unmarked (missed).
  const log: DoseLogEntry[] = [];
  const byId = new Map(medicines.map((m) => [m.id, m]));
  let n = 0;
  for (let offset = 0; offset <= SAMPLE_DAYS; offset++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    for (const dose of dosesForDay(day, schedules, byId, new Map())) {
      n++;
      const at = new Date(dose.scheduledAt);
      if (at.getTime() > now.getTime() - 2 * 3_600_000) continue; // recent doses stay due or upcoming
      if (n % 11 === 0) continue; // missed
      const action = n % 7 === 0 ? 'skipped' : 'taken';
      log.push({
        doseId: dose.id,
        medicineId: dose.medicineId,
        scheduleId: dose.scheduleId,
        medicineName: dose.medicineName,
        strength: dose.strength,
        doseAmount: dose.doseAmount,
        scheduledAt: dose.scheduledAt,
        action,
        recordedAt: new Date(at.getTime() + (n % 3) * 600_000).toISOString(),
        recordedBy: { role: 'patient', userId, name: 'You' },
      });
    }
  }

  const prescriptions: Prescription[] = [
    {
      id: 'sample-rx',
      userId,
      imageUri: '',
      doctorName: 'Sample Clinic',
      issuedDate: toIsoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)),
      notes: null,
      extraction: null,
      createdAt: since,
      updatedAt: since,
    },
  ];
  return { medicines, schedules, log, prescriptions };
}

import type { MedicationSchedule, ScheduleInput, ScheduleService } from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT A DATABASE.
 * Schedules are kept in memory only, per signed-in user, until the app closes.
 */

const SIMULATED_DELAY_MS = 300;
const store = new Map<string, MedicationSchedule[]>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function newId(): string {
  return `sch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const listFor = (userId: string) => store.get(userId) ?? [];

/** Whether a change affects when doses happen (and so needs a new `activeFrom`). */
function timingChanged(current: MedicationSchedule, input: ScheduleInput): boolean {
  return (
    current.type !== input.type ||
    JSON.stringify(current.times) !== JSON.stringify(input.times) ||
    JSON.stringify(current.frequency) !== JSON.stringify(input.frequency) ||
    current.startDate !== input.startDate
  );
}

export const devPreviewScheduleService: ScheduleService = {
  mode: 'development-preview',

  async list(userId) {
    await wait(SIMULATED_DELAY_MS);
    return [...listFor(userId)];
  },

  async save(userId, medicineId, input) {
    await wait(SIMULATED_DELAY_MS);
    const now = new Date().toISOString();
    const current = listFor(userId).find((s) => s.medicineId === medicineId);

    const next: MedicationSchedule = current
      ? {
          ...current,
          ...input,
          activeFrom: timingChanged(current, input) ? now : current.activeFrom,
          updatedAt: now,
        }
      : {
          ...input,
          id: newId(),
          userId,
          medicineId,
          activeFrom: now,
          createdAt: now,
          updatedAt: now,
        };

    store.set(userId, [...listFor(userId).filter((s) => s.medicineId !== medicineId), next]);
    return next;
  },

  async removeForMedicine(userId, medicineId) {
    await wait(SIMULATED_DELAY_MS);
    store.set(
      userId,
      listFor(userId).filter((s) => s.medicineId !== medicineId),
    );
  },
};

import type { DoseLogEntry, DoseLogService } from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT A DATABASE.
 * The patient's taken / skipped records, kept in memory only until the app closes.
 * Medication History (Module 9) reads from the same service.
 */

const SIMULATED_DELAY_MS = 200;
const store = new Map<string, DoseLogEntry[]>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const listFor = (userId: string) => store.get(userId) ?? [];

export const devPreviewDoseLogService: DoseLogService = {
  async list(userId) {
    await wait(SIMULATED_DELAY_MS);
    return [...listFor(userId)];
  },

  async record(userId, entry) {
    await wait(SIMULATED_DELAY_MS);
    store.set(userId, [...listFor(userId).filter((e) => e.doseId !== entry.doseId), entry]);
    return entry;
  },

  async clear(userId, doseId) {
    await wait(SIMULATED_DELAY_MS);
    store.set(
      userId,
      listFor(userId).filter((e) => e.doseId !== doseId),
    );
  },
};

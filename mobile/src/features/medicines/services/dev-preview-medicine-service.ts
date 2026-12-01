import type { Medicine, MedicineInput, MedicineOrigin, MedicineService, MedicineStatus } from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT A DATABASE.
 *
 * Medicines are kept in memory only, per signed-in user, for this app
 * session. Nothing is written to disk or sent anywhere, and everything is
 * lost when the app restarts. Backend integration (Module 10) will replace
 * this with an API-backed MedicineService (and local SQLite caching if needed).
 */

const SIMULATED_DELAY_MS = 350;
const store = new Map<string, Medicine[]>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function newId(): string {
  return `med_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function listFor(userId: string): Medicine[] {
  let list = store.get(userId);
  if (!list) {
    list = [];
    store.set(userId, list);
  }
  return list;
}

function findOrThrow(userId: string, id: string): Medicine {
  const medicine = listFor(userId).find((m) => m.id === id);
  if (!medicine) throw new Error('Medicine not found.');
  return medicine;
}

function replace(userId: string, next: Medicine): Medicine {
  store.set(
    userId,
    listFor(userId).map((m) => (m.id === next.id ? next : m)),
  );
  return next;
}

export const devPreviewMedicineService: MedicineService = {
  mode: 'development-preview',

  async list(userId) {
    await wait(SIMULATED_DELAY_MS);
    return [...listFor(userId)];
  },

  async create(userId, input: MedicineInput, origin?: MedicineOrigin) {
    await wait(SIMULATED_DELAY_MS);
    const now = new Date().toISOString();
    const medicine: Medicine = {
      ...input,
      id: newId(),
      userId,
      status: 'active',
      source: origin?.source ?? 'manual',
      prescriptionId: origin?.prescriptionId ?? null,
      activeSince: now,
      createdAt: now,
      updatedAt: now,
    };
    store.set(userId, [...listFor(userId), medicine]);
    return medicine;
  },

  async update(userId, id, input: MedicineInput) {
    await wait(SIMULATED_DELAY_MS);
    const current = findOrThrow(userId, id);
    return replace(userId, {
      ...current,
      ...input,
      updatedAt: new Date().toISOString(),
    });
  },

  async setStatus(userId, id, status: MedicineStatus) {
    await wait(SIMULATED_DELAY_MS);
    const current = findOrThrow(userId, id);
    const now = new Date().toISOString();
    const resumed = status === 'active' && current.status !== 'active';
    return replace(userId, {
      ...current,
      status,
      activeSince: resumed ? now : current.activeSince,
      updatedAt: now,
    });
  },

  async remove(userId, id) {
    await wait(SIMULATED_DELAY_MS);
    findOrThrow(userId, id);
    store.set(
      userId,
      listFor(userId).filter((m) => m.id !== id),
    );
  },
};

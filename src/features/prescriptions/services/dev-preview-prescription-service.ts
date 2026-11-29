import type {
  CandidateStatus,
  Prescription,
  PrescriptionExtraction,
  PrescriptionInput,
  PrescriptionService,
} from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT A DATABASE.
 *
 * Prescriptions (and the photo URIs) are kept in memory only, per signed-in
 * user, for this app session. Photos are not uploaded or copied anywhere.
 * Backend integration (Module 10) will replace this with secure storage.
 */

const SIMULATED_DELAY_MS = 350;
const store = new Map<string, Prescription[]>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function newId(): string {
  return `rx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function listFor(userId: string): Prescription[] {
  return store.get(userId) ?? [];
}

function findOrThrow(userId: string, id: string): Prescription {
  const prescription = listFor(userId).find((p) => p.id === id);
  if (!prescription) throw new Error('Prescription not found.');
  return prescription;
}

function save(userId: string, next: Prescription): Prescription {
  store.set(
    userId,
    listFor(userId).map((p) => (p.id === next.id ? next : p)),
  );
  return next;
}

export const devPreviewPrescriptionService: PrescriptionService = {
  mode: 'development-preview',

  async list(userId) {
    await wait(SIMULATED_DELAY_MS);
    return [...listFor(userId)];
  },

  async create(userId, input: PrescriptionInput) {
    await wait(SIMULATED_DELAY_MS);
    const now = new Date().toISOString();
    const prescription: Prescription = {
      ...input,
      id: newId(),
      userId,
      extraction: null,
      createdAt: now,
      updatedAt: now,
    };
    store.set(userId, [...listFor(userId), prescription]);
    return prescription;
  },

  async setExtraction(userId, id, extraction: PrescriptionExtraction) {
    await wait(SIMULATED_DELAY_MS);
    const current = findOrThrow(userId, id);
    return save(userId, {
      ...current,
      extraction,
      updatedAt: new Date().toISOString(),
    });
  },

  async setCandidateStatus(userId, id, candidateId, status: CandidateStatus, medicineId) {
    await wait(SIMULATED_DELAY_MS);
    const current = findOrThrow(userId, id);
    if (!current.extraction) throw new Error('This prescription has no extracted medicines.');
    const candidates = current.extraction.candidates.map((c) =>
      c.id === candidateId ? { ...c, status, medicineId } : c,
    );
    return save(userId, {
      ...current,
      extraction: { ...current.extraction, candidates },
      updatedAt: new Date().toISOString(),
    });
  },

  async remove(userId, id) {
    await wait(SIMULATED_DELAY_MS);
    findOrThrow(userId, id);
    store.set(
      userId,
      listFor(userId).filter((p) => p.id !== id),
    );
  },
};

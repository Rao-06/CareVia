import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';
import { usePlan } from '@/features/plan/context/plan-provider';
import { PREMIUM_REQUIRED_MESSAGES } from '@/features/plan/types';

import { samplePrescriptionReader } from '../dev/sample-prescription-reader';
import { prescriptionReader, prescriptionService } from '../services';
import type { CandidateStatus, Prescription, PrescriptionInput, ReadResult } from '../types';

type LoadState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; prescriptions: Prescription[] };

interface PrescriptionsContextValue {
  state: LoadState;
  /** Newest first. */
  prescriptions: Prescription[];
  /** Whether automatic reading can be used right now (false until the backend exists). */
  readerAvailable: boolean;
  reload: () => void;
  getById: (id: string) => Prescription | undefined;
  add: (input: PrescriptionInput) => Promise<Prescription>;
  /**
   * Reads the prescription photo and stores the extracted medicines for review.
   * `useSample` (development only) uses made-up sample results instead.
   */
  readMedicines: (id: string, options?: { useSample?: boolean }) => Promise<ReadResult>;
  setCandidateStatus: (
    id: string,
    candidateId: string,
    status: CandidateStatus,
    medicineId: string | null,
  ) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const PrescriptionsContext = createContext<PrescriptionsContextValue | null>(null);

const newestFirst = (a: Prescription, b: Prescription) => b.createdAt.localeCompare(a.createdAt);

/** Shares the signed-in patient's prescriptions. Mounted in src/app/(app)/_layout.tsx. */
export function PrescriptionsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const canRead = usePlan().can('prescriptionReading');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    prescriptionService
      .list(userId)
      .then((list) => active && setState({ status: 'ready', prescriptions: list.sort(newestFirst) }))
      .catch(
        () =>
          active &&
          setState({
            status: 'error',
            message: 'Your prescriptions could not be loaded.',
          }),
      );
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const requireUser = useCallback(() => {
    if (!userId) throw new Error('Not signed in.');
    return userId;
  }, [userId]);

  const upsert = useCallback((next: Prescription) => {
    setState((prev) =>
      prev.status === 'ready'
        ? {
            status: 'ready',
            prescriptions: [...prev.prescriptions.filter((p) => p.id !== next.id), next].sort(newestFirst),
          }
        : prev,
    );
  }, []);

  const add = useCallback(
    async (input: PrescriptionInput) => {
      const prescription = await prescriptionService.create(requireUser(), input);
      upsert(prescription);
      return prescription;
    },
    [requireUser, upsert],
  );

  const prescriptions = useMemo(() => (state.status === 'ready' ? state.prescriptions : []), [state]);
  const getById = useCallback((id: string) => prescriptions.find((p) => p.id === id), [prescriptions]);

  const readMedicines = useCallback(
    async (id: string, options?: { useSample?: boolean }): Promise<ReadResult> => {
      const user = requireUser();
      const prescription = prescriptions.find((p) => p.id === id);
      if (!prescription)
        return {
          status: 'failed',
          message: 'This prescription could not be found.',
        };

      // Reading is Premium-only. The server refuses it too; this also covers the
      // preview and development sample results, which never reach the server.
      if (!canRead) return { status: 'premium_required', message: PREMIUM_REQUIRED_MESSAGES.prescriptionReading };

      const reader = options?.useSample && __DEV__ ? samplePrescriptionReader : prescriptionReader;
      try {
        const result = await reader.read(prescription);
        if (result.status === 'ok') upsert(await prescriptionService.setExtraction(user, id, result.extraction));
        return result;
      } catch {
        return {
          status: 'failed',
          message: 'The photo could not be read. Please try again, or add the medicines yourself.',
        };
      }
    },
    [requireUser, prescriptions, upsert, canRead],
  );

  const setCandidateStatus = useCallback(
    async (id: string, candidateId: string, status: CandidateStatus, medicineId: string | null) => {
      upsert(await prescriptionService.setCandidateStatus(requireUser(), id, candidateId, status, medicineId));
    },
    [requireUser, upsert],
  );

  const remove = useCallback(
    async (id: string) => {
      await prescriptionService.remove(requireUser(), id);
      setState((prev) =>
        prev.status === 'ready'
          ? {
              status: 'ready',
              prescriptions: prev.prescriptions.filter((p) => p.id !== id),
            }
          : prev,
      );
    },
    [requireUser],
  );

  const value = useMemo<PrescriptionsContextValue>(
    () => ({
      state,
      prescriptions,
      readerAvailable: prescriptionReader.available,
      reload,
      getById,
      add,
      readMedicines,
      setCandidateStatus,
      remove,
    }),
    [state, prescriptions, reload, getById, add, readMedicines, setCandidateStatus, remove],
  );

  return <PrescriptionsContext.Provider value={value}>{children}</PrescriptionsContext.Provider>;
}

export function usePrescriptions(): PrescriptionsContextValue {
  const context = useContext(PrescriptionsContext);
  if (!context) throw new Error('usePrescriptions must be used inside <PrescriptionsProvider>.');
  return context;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';

import { medicineService } from '../services';
import type { Medicine, MedicineDataMode, MedicineInput, MedicineOrigin, MedicineStatus } from '../types';

type LoadState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; medicines: Medicine[] };

interface MedicinesContextValue {
  state: LoadState;
  /** Loaded medicines sorted by name, or an empty list while loading / after an error. */
  medicines: Medicine[];
  mode: MedicineDataMode;
  reload: () => void;
  getById: (id: string) => Medicine | undefined;
  /** The mutations below throw on failure so screens can show an error. */
  add: (input: MedicineInput, origin?: MedicineOrigin) => Promise<Medicine>;
  update: (id: string, input: MedicineInput) => Promise<Medicine>;
  setStatus: (id: string, status: MedicineStatus) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const MedicinesContext = createContext<MedicinesContextValue | null>(null);

const byName = (a: Medicine, b: Medicine) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/**
 * Shares the signed-in patient's medicine list with every screen, so the
 * Medicines tab, detail screens and dashboard always show the same data.
 * Mounted in src/app/(app)/_layout.tsx and discarded on sign-out.
 */
export function MedicinesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    medicineService
      .list(userId)
      .then((medicines) => active && setState({ status: 'ready', medicines: medicines.sort(byName) }))
      .catch(
        () =>
          active &&
          setState({
            status: 'error',
            message: 'Your medicines could not be loaded.',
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

  /** Applies a change to the loaded list (no-op if the list is not loaded). */
  const patch = useCallback((change: (list: Medicine[]) => Medicine[]) => {
    setState((prev) =>
      prev.status === 'ready' ? { status: 'ready', medicines: change(prev.medicines).sort(byName) } : prev,
    );
  }, []);

  const requireUser = useCallback(() => {
    if (!userId) throw new Error('Not signed in.');
    return userId;
  }, [userId]);

  const add = useCallback(
    async (input: MedicineInput, origin?: MedicineOrigin) => {
      const medicine = await medicineService.create(requireUser(), input, origin);
      patch((list) => [...list, medicine]);
      return medicine;
    },
    [requireUser, patch],
  );

  const update = useCallback(
    async (id: string, input: MedicineInput) => {
      const medicine = await medicineService.update(requireUser(), id, input);
      patch((list) => list.map((m) => (m.id === id ? medicine : m)));
      return medicine;
    },
    [requireUser, patch],
  );

  const setStatus = useCallback(
    async (id: string, status: MedicineStatus) => {
      const medicine = await medicineService.setStatus(requireUser(), id, status);
      patch((list) => list.map((m) => (m.id === id ? medicine : m)));
    },
    [requireUser, patch],
  );

  const remove = useCallback(
    async (id: string) => {
      await medicineService.remove(requireUser(), id);
      patch((list) => list.filter((m) => m.id !== id));
    },
    [requireUser, patch],
  );

  const medicines = useMemo(() => (state.status === 'ready' ? state.medicines : []), [state]);
  const getById = useCallback((id: string) => medicines.find((m) => m.id === id), [medicines]);

  const value = useMemo<MedicinesContextValue>(
    () => ({
      state,
      medicines,
      mode: medicineService.mode,
      reload,
      getById,
      add,
      update,
      setStatus,
      remove,
    }),
    [state, medicines, reload, getById, add, update, setStatus, remove],
  );

  return <MedicinesContext.Provider value={value}>{children}</MedicinesContext.Provider>;
}

export function useMedicines(): MedicinesContextValue {
  const context = useContext(MedicinesContext);
  if (!context) throw new Error('useMedicines must be used inside <MedicinesProvider>.');
  return context;
}

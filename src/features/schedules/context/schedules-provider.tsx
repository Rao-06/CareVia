import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/context/auth-provider';
import type { DoseAction, DoseRecord, ScheduledDose } from '@/types/dose';

import { doseLogService, scheduleService } from '../services';
import type { DoseLogEntry, MedicationSchedule, ScheduleDataMode, ScheduleInput } from '../types';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; schedules: MedicationSchedule[]; log: DoseLogEntry[] };

interface SchedulesContextValue {
  state: LoadState;
  schedules: MedicationSchedule[];
  /** The patient's taken / skipped records, by dose id. */
  records: Map<string, DoseRecord>;
  log: DoseLogEntry[];
  mode: ScheduleDataMode;
  reload: () => void;
  /**
   * Fetches the latest schedules and records without showing a loading state,
   * e.g. to pick up doses a caregiver marked. Also runs when the app returns
   * to the foreground.
   */
  refresh: () => void;
  getForMedicine: (medicineId: string) => MedicationSchedule | undefined;
  save: (medicineId: string, input: ScheduleInput) => Promise<MedicationSchedule>;
  removeForMedicine: (medicineId: string) => Promise<void>;
  /** Records that the patient took or skipped a dose. Only ever called from an explicit patient action. */
  recordDose: (dose: ScheduledDose, action: DoseAction) => Promise<void>;
  undoDose: (doseId: string) => Promise<void>;
}

const SchedulesContext = createContext<SchedulesContextValue | null>(null);

/** Shares schedules and dose records. Mounted in src/app/(app)/_layout.tsx. */
export function SchedulesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const userName = session?.user.fullName ?? '';
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([scheduleService.list(userId), doseLogService.list(userId)])
      .then(([schedules, log]) => active && setState({ status: 'ready', schedules, log }))
      .catch(
        () =>
          active &&
          setState({
            status: 'error',
            message: 'Your medicine schedules could not be loaded.',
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

  // Quiet refresh: only replaces data that is already shown, and at most one request at a time.
  const refreshing = useRef(false);
  const refresh = useCallback(() => {
    if (!userId || refreshing.current) return;
    refreshing.current = true;
    Promise.all([scheduleService.list(userId), doseLogService.list(userId)])
      .then(([schedules, log]) =>
        setState((prev) => (prev.status === 'ready' ? { status: 'ready', schedules, log } : prev)),
      )
      .catch(() => undefined) // keep showing what we have; the next refresh will try again
      .finally(() => {
        refreshing.current = false;
      });
  }, [userId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const requireUser = useCallback(() => {
    if (!userId) throw new Error('Not signed in.');
    return userId;
  }, [userId]);

  const patch = useCallback(
    (
      change: (s: {
        schedules: MedicationSchedule[];
        log: DoseLogEntry[];
      }) => Partial<{ schedules: MedicationSchedule[]; log: DoseLogEntry[] }>,
    ) => {
      setState((prev) => (prev.status === 'ready' ? { ...prev, ...change(prev) } : prev));
    },
    [],
  );

  const save = useCallback(
    async (medicineId: string, input: ScheduleInput) => {
      const schedule = await scheduleService.save(requireUser(), medicineId, input);
      patch(({ schedules }) => ({
        schedules: [...schedules.filter((s) => s.medicineId !== medicineId), schedule],
      }));
      return schedule;
    },
    [requireUser, patch],
  );

  const removeForMedicine = useCallback(
    async (medicineId: string) => {
      await scheduleService.removeForMedicine(requireUser(), medicineId);
      patch(({ schedules }) => ({
        schedules: schedules.filter((s) => s.medicineId !== medicineId),
      }));
    },
    [requireUser, patch],
  );

  const recordDose = useCallback(
    async (dose: ScheduledDose, action: DoseAction) => {
      const entry = await doseLogService.record(requireUser(), {
        doseId: dose.id,
        medicineId: dose.medicineId,
        scheduleId: dose.scheduleId,
        medicineName: dose.medicineName,
        strength: dose.strength,
        doseAmount: dose.doseAmount,
        scheduledAt: dose.scheduledAt,
        action,
        recordedAt: new Date().toISOString(),
        recordedBy: { role: 'patient', userId: requireUser(), name: userName },
      });
      patch(({ log }) => ({
        log: [...log.filter((e) => e.doseId !== dose.id), entry],
      }));
    },
    [requireUser, patch, userName],
  );

  const undoDose = useCallback(
    async (doseId: string) => {
      await doseLogService.clear(requireUser(), doseId);
      patch(({ log }) => ({ log: log.filter((e) => e.doseId !== doseId) }));
    },
    [requireUser, patch],
  );

  const schedules = useMemo(() => (state.status === 'ready' ? state.schedules : []), [state]);
  const log = useMemo(() => (state.status === 'ready' ? state.log : []), [state]);
  const records = useMemo(
    () =>
      new Map(
        log.map((e) => [
          e.doseId,
          {
            action: e.action,
            recordedAt: e.recordedAt,
            recordedBy: e.recordedBy,
          } satisfies DoseRecord,
        ]),
      ),
    [log],
  );
  const getForMedicine = useCallback(
    (medicineId: string) => schedules.find((s) => s.medicineId === medicineId),
    [schedules],
  );

  const value = useMemo<SchedulesContextValue>(
    () => ({
      state,
      schedules,
      records,
      log,
      mode: scheduleService.mode,
      reload,
      refresh,
      getForMedicine,
      save,
      removeForMedicine,
      recordDose,
      undoDose,
    }),
    [state, schedules, records, log, reload, refresh, getForMedicine, save, removeForMedicine, recordDose, undoDose],
  );

  return <SchedulesContext.Provider value={value}>{children}</SchedulesContext.Provider>;
}

export function useSchedules(): SchedulesContextValue {
  const context = useContext(SchedulesContext);
  if (!context) throw new Error('useSchedules must be used inside <SchedulesProvider>.');
  return context;
}

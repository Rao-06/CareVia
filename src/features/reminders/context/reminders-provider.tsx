import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';

import { DEFAULT_REMINDER_SETTINGS } from '../constants';
import { planReminders } from '../logic/plan-reminders';
import {
  cancelAllReminders,
  getExactAlarmPermission,
  getNotificationPermission,
  requestExactAlarmPermission,
  requestNotificationPermission,
  syncReminders,
} from '../services/notification-scheduler';
import type { ExactAlarmPermission, NotificationPermission, PlannedReminder, ReminderSettings } from '../types';

const SYNC_DEBOUNCE_MS = 500;

export type SyncStatus =
  | { state: 'idle' }
  | { state: 'syncing' }
  | { state: 'done'; count: number; at: Date }
  | { state: 'off' }
  | { state: 'error'; message: string };

interface RemindersContextValue {
  settings: ReminderSettings;
  updateSettings: (change: Partial<ReminderSettings>) => void;
  permission: NotificationPermission;
  exactAlarm: ExactAlarmPermission;
  requestPermission: () => Promise<void>;
  requestExactAlarm: () => Promise<void>;
  /** Reminders Carevia wants on the phone right now (soonest first). */
  planned: PlannedReminder[];
  sync: SyncStatus;
}

const RemindersContext = createContext<RemindersContextValue | null>(null);

/**
 * Keeps the phone's scheduled reminders in step with the patient's schedules,
 * medicines, dose records and reminder settings. Re-plans whenever any of
 * those change and whenever Carevia comes back to the foreground (which also
 * moves the 7-day planning window forward).
 *
 * Settings are kept in memory in the development preview, like all other data.
 */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const medicines = useMedicines();
  const schedules = useSchedules();
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [permission, setPermission] = useState<NotificationPermission>({
    status: 'unknown',
  });
  const [exactAlarm, setExactAlarm] = useState<ExactAlarmPermission>(null);
  const [planTime, setPlanTime] = useState(() => new Date());
  const [sync, setSync] = useState<SyncStatus>({ state: 'idle' });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const disposed = useRef(false);

  // On sign-out this provider unmounts: skip queued updates and remove every
  // reminder once any in-flight update has finished.
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      queue.current = queue.current.then(() => cancelAllReminders()).catch(() => undefined);
    };
  }, []);

  // Check permissions on start and whenever the app returns to the foreground
  // (the patient may have changed them in the phone's settings). Returning to
  // the foreground also moves the planning window forward.
  useEffect(() => {
    let mounted = true;
    const check = () => {
      Promise.all([getNotificationPermission(), getExactAlarmPermission()])
        .then(([notifications, exact]) => {
          if (!mounted) return;
          setPermission(notifications);
          setExactAlarm(exact);
        })
        .catch(() => undefined);
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        check();
        setPlanTime(new Date());
      }
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const dataReady = medicines.state.status === 'ready' && schedules.state.status === 'ready';

  const planned = useMemo(() => {
    if (!dataReady) return [];
    return planReminders({
      now: planTime,
      schedules: schedules.schedules,
      medicinesById: new Map(medicines.medicines.map((m) => [m.id, m])),
      records: schedules.records,
      settings,
    });
  }, [dataReady, planTime, schedules.schedules, schedules.records, medicines.medicines, settings]);

  // Apply the plan to the phone. Debounced, and run one at a time so quick
  // changes cannot interleave and leave duplicate or stale reminders behind.
  useEffect(() => {
    if (!dataReady || permission.status === 'unknown') return;
    const active = settings.enabled && permission.status === 'granted';
    const timer = setTimeout(() => {
      queue.current = queue.current
        .then(async () => {
          if (disposed.current) return;
          if (!active) {
            await cancelAllReminders();
            setSync({ state: 'off' });
            return;
          }
          setSync({ state: 'syncing' });
          const count = await syncReminders(planned);
          setSync({ state: 'done', count, at: new Date() });
        })
        .catch(() =>
          setSync({
            state: 'error',
            message: 'Reminders could not be updated on this phone.',
          }),
        );
    }, SYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dataReady, planned, settings.enabled, permission.status]);

  const updateSettings = useCallback((change: Partial<ReminderSettings>) => {
    setSettings((prev) => ({ ...prev, ...change }));
  }, []);

  const requestPermission = useCallback(async () => {
    setPermission(await requestNotificationPermission());
  }, []);

  const requestExactAlarm = useCallback(async () => {
    const result = await requestExactAlarmPermission();
    if (result) setExactAlarm(result);
  }, []);

  const value = useMemo<RemindersContextValue>(
    () => ({
      settings,
      updateSettings,
      permission,
      exactAlarm,
      requestPermission,
      requestExactAlarm,
      planned,
      sync,
    }),
    [settings, updateSettings, permission, exactAlarm, requestPermission, requestExactAlarm, planned, sync],
  );

  return <RemindersContext.Provider value={value}>{children}</RemindersContext.Provider>;
}

export function useReminders(): RemindersContextValue {
  const context = useContext(RemindersContext);
  if (!context) throw new Error('useReminders must be used inside <RemindersProvider>.');
  return context;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as Notifications from 'expo-notifications';
import { Alert, AppState } from 'react-native';

import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { useCare } from '@/features/caregivers/context/care-provider';
import { careService } from '@/features/caregivers/services';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { usePlan } from '@/features/plan/context/plan-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';

import { DEFAULT_REMINDER_SETTINGS } from '../constants';
import { planCareReminders, type CaredPerson } from '../logic/plan-care-reminders';
import { planReminders } from '../logic/plan-reminders';
import { dosesForReminderAction } from '../logic/reminder-actions';
import {
  cancelAllReminders,
  describeNotificationError,
  getExactAlarmPermission,
  getNotificationPermission,
  requestExactAlarmPermission,
  requestNotificationPermission,
  syncReminders,
} from '../services/notification-scheduler';
import { onReminderAction, takeReminderActions } from '../services/reminder-action-queue';
import { loadReminderSettings, saveReminderSettings } from '../services/settings-store';
import type { ExactAlarmPermission, NotificationPermission, PlannedReminder, ReminderSettings } from '../types';

const SYNC_DEBOUNCE_MS = 500;

export type SyncStatus =
  | { state: 'idle' }
  | { state: 'syncing' }
  | { state: 'done'; count: number; at: Date; alarmProblem: string | null }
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
 * Settings are saved on this phone for the signed-in account (secure store),
 * because reminders are local to the phone. Nothing is planned until they have
 * loaded, so a patient who turned reminders off never gets a burst on start-up.
 */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const medicines = useMedicines();
  const schedules = useSchedules();
  const callsAllowed = usePlan().can('callReminders');
  const sessionUser = useAuth().session?.user ?? null;
  const userId = sessionUser?.id ?? null;
  // A caregiver account gets reminders for the people it helps, not for itself.
  const caregiver = isCaregiverAccount(sessionUser);
  const care = useCare();
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const settingsLoaded = userId !== null && settingsFor === userId;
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

  // Load this account's saved settings (defaults if none were saved).
  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadReminderSettings(userId).then((saved) => {
      if (!active) return;
      setSettings(saved);
      setSettingsFor(userId);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  // Save every change once loaded (best effort; see settings-store).
  useEffect(() => {
    if (settingsLoaded && userId) saveReminderSettings(userId, settings);
  }, [settingsLoaded, userId, settings]);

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

  // Caregiver: the planned doses each person shared ("See today's doses"), read again when planning moves on.
  const [cared, setCared] = useState<CaredPerson[] | null>(null);
  const { actor, peopleICareFor, state: careState } = care;
  useEffect(() => {
    if (!caregiver || !actor || careState.status !== 'ready') return;
    let active = true;
    Promise.all(
      peopleICareFor.map((link) =>
        careService
          .getPatientView(actor, link.id, planTime)
          .then((view): CaredPerson => ({ linkId: link.id, name: link.patientName, doses: view.upcomingDoses ?? view.todayDoses ?? [] }))
          .catch((): CaredPerson => ({ linkId: link.id, name: link.patientName, doses: [] })),
      ),
    ).then((people) => active && setCared(people));
    return () => {
      active = false;
    };
  }, [caregiver, actor, careState.status, peopleICareFor, planTime]);

  const dataReady = caregiver
    ? settingsLoaded && cared !== null
    : settingsLoaded && medicines.state.status === 'ready' && schedules.state.status === 'ready';

  const planned = useMemo(() => {
    if (!dataReady) return [];
    if (caregiver) return planCareReminders(planTime, cared ?? [], settings);
    return planReminders({
      now: planTime,
      schedules: schedules.schedules,
      medicinesById: new Map(medicines.medicines.map((m) => [m.id, m])),
      records: schedules.records,
      settings,
      callsAllowed,
    });
  }, [dataReady, caregiver, cared, planTime, schedules.schedules, schedules.records, medicines.medicines, settings, callsAllowed]);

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
          const { count, alarmProblem } = await syncReminders(planned, { alarm: settings.alarmSound });
          setSync({ state: 'done', count, at: new Date(), alarmProblem });
        })
        .catch((error: unknown) => {
          const reason = describeNotificationError(error);
          console.warn(`[carevia] reminders could not be scheduled: ${reason}`);
          setSync({
            state: 'error',
            message: `Reminders could not be updated on this phone. Reason: ${reason}`,
          });
        });
    }, SYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [dataReady, planned, settings.enabled, settings.alarmSound, permission.status]);

  // Taken / Skip pressed on a reminder: record those doses once the data has loaded.
  const { recordDose } = schedules;
  const [actionTick, setActionTick] = useState(0);
  useEffect(() => onReminderAction(() => setActionTick((n) => n + 1)), []);
  useEffect(() => {
    if (!dataReady) return;
    const requests = takeReminderActions();
    if (requests.length === 0) return;
    const medicinesById = new Map(medicines.medicines.map((m) => [m.id, m]));
    void (async () => {
      for (const request of requests) {
        Notifications.dismissNotificationAsync(request.notificationId).catch(() => undefined);
        const doses = dosesForReminderAction(request, schedules.schedules, medicinesById, schedules.records);
        try {
          for (const dose of doses) await recordDose(dose, request.action);
        } catch {
          Alert.alert(
            'Dose not saved',
            `Carevia could not mark this dose as ${request.action}. Please mark it on the Home screen.`,
          );
        }
      }
    })();
  }, [actionTick, dataReady, medicines.medicines, schedules.schedules, schedules.records, recordDose]);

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

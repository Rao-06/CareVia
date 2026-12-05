export interface ReminderSettings {
  /** Master switch for all medicine reminders. */
  enabled: boolean;
  /**
   * Show medicine names in reminders. Off by default, because reminders can
   * appear on the lock screen where other people may see them.
   */
  showMedicineNames: boolean;
  /** Send a second reminder if a dose is still not marked after `followUpMinutes`. */
  followUpEnabled: boolean;
  followUpMinutes: number;
  /**
   * Premium, off by default: a dose reminder also opens Carevia's simulated
   * call screen (a demo inside the app, never a real phone call).
   */
  demoCallEnabled: boolean;
  /**
   * Off by default: reminders sound like an alarm instead of a notification.
   * They play at the phone's alarm volume (so they are heard when the ringer is
   * on silent), vibrate longer, and stay until answered (Taken, Skip, or a tap).
   */
  alarmSound: boolean;
}

export type ReminderKind = 'dose' | 'follow-up';

/** One notification Carevia plans to show. Computed from schedules; never stored as data. */
export interface PlannedReminder {
  /** Stable notification identifier, so re-planning replaces instead of duplicating. */
  id: string;
  kind: ReminderKind;
  fireAt: Date;
  /** The doses this reminder is about (all planned for the same time). */
  doseIds: string[];
  title: string;
  body: string;
  /** When the doses are planned (ISO). The same as fireAt for a first reminder. */
  doseTime: string;
  /** Open the simulated call screen for this reminder (Premium demo call, first reminders only). */
  call: boolean;
}

export type NotificationPermission =
  | { status: 'unknown' }
  | { status: 'granted' }
  /** canAskAgain = false means the patient must allow it in the phone's settings. */
  | { status: 'denied'; canAskAgain: boolean }
  | { status: 'undetermined' };

/** Android 12+: whether reminders can fire at the exact minute. Always true elsewhere. */
export type ExactAlarmPermission = {
  granted: boolean;
  canAskAgain: boolean;
} | null;

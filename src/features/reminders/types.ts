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

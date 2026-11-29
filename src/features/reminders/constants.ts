import type { ReminderSettings } from './types';

/** Android notification channel for medicine reminders. */
export const REMINDER_CHANNEL_ID = 'medication-reminders';

/** Every notification Carevia schedules starts with this, so only ours are ever cancelled. */
export const REMINDER_ID_PREFIX = 'carevia-reminder:';

/**
 * Reminders are planned this many days ahead and re-planned each time the app
 * opens or data changes. One-off reminders (instead of repeating ones) are used
 * so end dates, "every few days" schedules and doses already taken are respected.
 */
export const REMINDER_WINDOW_DAYS = 7;

/** iOS keeps at most 64 pending local notifications per app; stay safely below. */
export const MAX_SCHEDULED_REMINDERS = 60;

export const FOLLOW_UP_OPTIONS = [
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
] as const;

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  showMedicineNames: false,
  followUpEnabled: true,
  followUpMinutes: 30,
};

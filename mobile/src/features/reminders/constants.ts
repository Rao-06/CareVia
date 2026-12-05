import type { ReminderSettings } from './types';

/**
 * Android notification channel for medicine reminders. "-v2": the first
 * channels asked for a sound named 'default', which Android stored as no
 * sound, and a channel's sound can't be changed once created.
 */
export const REMINDER_CHANNEL_ID = 'medication-reminders-v2';

/**
 * Android channel for alarm-style reminders. A channel's sound settings are
 * fixed once created, so alarm reminders get their own channel.
 */
export const ALARM_CHANNEL_ID = 'medication-alarms-v2';

/** Channels from earlier versions, removed so they don't linger in the phone's settings. */
export const OLD_CHANNEL_IDS = ['medication-reminders', 'medication-alarms'];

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
  demoCallEnabled: false,
  alarmSound: false,
};

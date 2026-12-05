import { DEFAULT_REMINDER_SETTINGS, FOLLOW_UP_OPTIONS } from '../constants';
import type { ReminderSettings } from '../types';

/**
 * Reminder settings are kept on this phone only (reminders are local
 * notifications, so they belong to the device, not the account on the
 * server). One entry per signed-in account, so two people sharing a phone
 * keep their own choices.
 */
export const SETTINGS_KEY_PREFIX = 'carevia.reminder-settings.';

/** Secure-store keys may only contain letters, digits, ".", "-" and "_". */
export function settingsKey(userId: string): string {
  return SETTINGS_KEY_PREFIX + userId.replace(/[^A-Za-z0-9._-]/g, '_');
}

const FOLLOW_UP_MINUTES: readonly number[] = FOLLOW_UP_OPTIONS.map((o) => Number(o.value));

/**
 * Reads stored settings defensively: anything missing, unknown or of the wrong
 * type falls back to the default, so a damaged or older entry can never turn
 * on something the patient did not choose (e.g. medicine names on the lock screen).
 */
export function parseStoredSettings(raw: string | null): ReminderSettings {
  if (!raw) return DEFAULT_REMINDER_SETTINGS;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return DEFAULT_REMINDER_SETTINGS;
  const stored = value as Record<string, unknown>;
  const flag = (key: keyof ReminderSettings) =>
    typeof stored[key] === 'boolean' ? (stored[key] as boolean) : (DEFAULT_REMINDER_SETTINGS[key] as boolean);
  const minutes = stored.followUpMinutes;
  return {
    enabled: flag('enabled'),
    showMedicineNames: flag('showMedicineNames'),
    followUpEnabled: flag('followUpEnabled'),
    followUpMinutes:
      typeof minutes === 'number' && FOLLOW_UP_MINUTES.includes(minutes)
        ? minutes
        : DEFAULT_REMINDER_SETTINGS.followUpMinutes,
    demoCallEnabled: flag('demoCallEnabled'),
    alarmSound: flag('alarmSound'),
  };
}

export function serializeSettings(settings: ReminderSettings): string {
  return JSON.stringify(settings);
}

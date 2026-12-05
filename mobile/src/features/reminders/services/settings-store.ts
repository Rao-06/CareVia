import * as SecureStore from 'expo-secure-store';

import { parseStoredSettings, serializeSettings, settingsKey } from '../logic/stored-settings';
import type { ReminderSettings } from '../types';

/** Saved reminder settings for this account on this phone (defaults if none or unreadable). */
export async function loadReminderSettings(userId: string): Promise<ReminderSettings> {
  const raw = await SecureStore.getItemAsync(settingsKey(userId)).catch(() => null);
  return parseStoredSettings(raw);
}

/** Best effort: if saving fails, the settings still apply until the app restarts. */
export async function saveReminderSettings(userId: string, settings: ReminderSettings): Promise<void> {
  await SecureStore.setItemAsync(settingsKey(userId), serializeSettings(settings)).catch(() => undefined);
}

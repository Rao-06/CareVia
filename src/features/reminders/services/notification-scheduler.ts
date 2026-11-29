import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { REMINDER_CHANNEL_ID, REMINDER_ID_PREFIX } from '../constants';
import type { ExactAlarmPermission, NotificationPermission, PlannedReminder } from '../types';

/**
 * The only file that talks to expo-notifications. Reminders are LOCAL
 * notifications scheduled on this phone — nothing is sent to a server.
 */

/** Android 8+: reminders need their own channel (created before asking permission). */
export async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: 'Medicine reminders',
    description: 'Reminders when it is time to take your medicines.',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 200, 300],
    sound: 'default',
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
  });
}

function toPermission(response: Notifications.NotificationPermissionsStatus): NotificationPermission {
  if (Platform.OS === 'ios' && response.ios) {
    const s = response.ios.status;
    if (
      s === IosAuthorizationStatus.AUTHORIZED ||
      s === IosAuthorizationStatus.PROVISIONAL ||
      s === IosAuthorizationStatus.EPHEMERAL
    ) {
      return { status: 'granted' };
    }
    if (s === IosAuthorizationStatus.NOT_DETERMINED) return { status: 'undetermined' };
    return { status: 'denied', canAskAgain: response.canAskAgain };
  }
  if (response.granted) return { status: 'granted' };
  if (response.status === 'undetermined') return { status: 'undetermined' };
  return { status: 'denied', canAskAgain: response.canAskAgain };
}

export async function getNotificationPermission(): Promise<NotificationPermission> {
  return toPermission(await Notifications.getPermissionsAsync());
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  await ensureReminderChannel();
  return toPermission(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    }),
  );
}

/** Android 12+ only: whether reminders can fire at the exact minute. */
export async function getExactAlarmPermission(): Promise<ExactAlarmPermission> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return null;
  try {
    const r = await Notifications.getExactAlarmPermissionsAsync();
    return { granted: r.granted, canAskAgain: r.canAskAgain };
  } catch {
    return null;
  }
}

/** Opens the Android "Alarms & reminders" setting. Returns the new state, or null if unavailable. */
export async function requestExactAlarmPermission(): Promise<ExactAlarmPermission> {
  if (Platform.OS !== 'android') return null;
  try {
    const r = await Notifications.requestExactAlarmPermissionsAsync();
    return { granted: r.granted, canAskAgain: r.canAskAgain };
  } catch {
    // Rejects when the app does not declare SCHEDULE_EXACT_ALARM (e.g. inside Expo Go).
    return null;
  }
}

async function scheduledCareviaIds(): Promise<string[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map((n) => n.identifier).filter((id) => id.startsWith(REMINDER_ID_PREFIX));
}

/** Removes every reminder Carevia scheduled (other apps' notifications are never touched). */
export async function cancelAllReminders(): Promise<void> {
  const ids = await scheduledCareviaIds();
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

/**
 * Makes the phone's scheduled reminders match `planned` exactly: everything
 * Carevia scheduled before is cancelled, then the plan is scheduled again.
 * Stable identifiers mean a reminder is never duplicated.
 */
export async function syncReminders(planned: PlannedReminder[]): Promise<number> {
  await cancelAllReminders();
  await ensureReminderChannel();

  for (const reminder of planned) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: {
        title: reminder.title,
        body: reminder.body,
        sound: 'default',
        priority: 'high',
        interruptionLevel: 'timeSensitive',
        // Tapping a reminder opens Home; it never marks anything as taken.
        data: { url: '/', kind: reminder.kind },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireAt,
        channelId: REMINDER_CHANNEL_ID,
      },
    });
  }
  return planned.length;
}

/** A sample reminder in a few seconds, so the patient can check sound and appearance. */
export async function sendTestReminder(): Promise<void> {
  await ensureReminderChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: `${REMINDER_ID_PREFIX}test:${Date.now()}`,
    content: {
      title: 'Test reminder',
      body: 'This is how Carevia will remind you about your medicines.',
      sound: 'default',
      priority: 'high',
      data: { url: '/', kind: 'test' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
}

/** How reminders appear while Carevia is open. Call once at startup. */
export function configureForegroundPresentation(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      // On Android, false would also hide the drop-down alert.
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

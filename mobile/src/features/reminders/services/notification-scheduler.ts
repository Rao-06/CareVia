import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationVisibility,
  IosAuthorizationStatus,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { ALARM_CHANNEL_ID, OLD_CHANNEL_IDS, REMINDER_CHANNEL_ID, REMINDER_ID_PREFIX } from '../constants';
import { DOSE_ACTION_SKIP, DOSE_ACTION_TAKEN, DOSE_CATEGORY_ID } from '../logic/reminder-actions';
import type { ExactAlarmPermission, NotificationPermission, PlannedReminder } from '../types';
import { ringingAlarm } from './ringing-alarm';

/**
 * The only file that talks to expo-notifications. Reminders are LOCAL
 * notifications scheduled on this phone — nothing is sent to a server.
 */

/** The reason an expo-notifications call failed, short enough to show on screen. */
export function describeNotificationError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, ' ').trim().slice(0, 600) || 'Unknown error';
}

/**
 * Taken / Skip buttons on dose reminders. They open Carevia for a moment,
 * which records the dose (see reminder-action-queue). Best effort: without
 * them, reminders still work and a tap opens Carevia.
 */
async function ensureDoseActions(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY_ID, [
      { identifier: DOSE_ACTION_TAKEN, buttonTitle: 'Taken', options: { opensAppToForeground: true } },
      { identifier: DOSE_ACTION_SKIP, buttonTitle: 'Skip', options: { opensAppToForeground: true } },
    ]);
  } catch (error) {
    console.warn(`[carevia] reminder buttons unavailable: ${describeNotificationError(error)}`);
  }
}

type ChannelSettings = Notifications.NotificationChannelInput;

let oldChannelsRemoved = false;

async function createChannel(channelId: string, settings: ChannelSettings): Promise<void> {
  if (!oldChannelsRemoved) {
    oldChannelsRemoved = true;
    await Promise.all(OLD_CHANNEL_IDS.map((id) => Notifications.deleteNotificationChannelAsync(id).catch(() => undefined)));
  }
  await Notifications.setNotificationChannelAsync(channelId, settings);
}

/** Android 8+: reminders need their own channel (created before asking permission). */
export async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await createChannel(REMINDER_CHANNEL_ID, {
    name: 'Medicine reminders',
    description: 'Reminders when it is time to take your medicines.',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 200, 300],
    // No `sound`: the channel then uses the phone's default sound. ('default' here is
    // looked up as a custom sound file and logs an error.)
    audioAttributes: {
      usage: AndroidAudioUsage.NOTIFICATION,
      contentType: AndroidAudioContentType.SONIFICATION,
      flags: { enforceAudibility: false, requestHardwareAudioVideoSynchronization: false },
    },
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
  });
}

/**
 * Android: alarm-style reminders. The sound plays through the ALARM stream, so
 * it uses the phone's alarm volume and is heard when the ringer is on silent
 * (Do Not Disturb still applies unless the patient allows Carevia in it).
 */
async function ensureAlarmChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await createChannel(ALARM_CHANNEL_ID, {
    name: 'Medicine alarms',
    description: 'Alarm-style medicine reminders, played at alarm volume.',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 800, 400, 800, 400, 800, 400, 800],
    audioAttributes: {
      usage: AndroidAudioUsage.ALARM,
      contentType: AndroidAudioContentType.SONIFICATION,
      flags: { enforceAudibility: false, requestHardwareAudioVideoSynchronization: false },
    },
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
  });
}

export interface ReminderStyle {
  /** Alarm sound, longer vibration, and the reminder stays until it is answered. */
  alarm: boolean;
}

/** Logs a channel failure in full (code and native cause) so it can be diagnosed from the device log. */
function logChannelFailure(channelId: string, error: unknown): void {
  const e = error as { code?: unknown; message?: unknown; stack?: unknown };
  console.warn(`[carevia] channel "${channelId}" failed: code=${String(e?.code)} message=${String(e?.message)}`);
}

/**
 * The channel to use, and why the alarm one could not be (null when it could,
 * or was not asked for). channelId is undefined when this phone cannot create
 * channels at all: Expo Go 58.0.5 rejects every channel with a
 * NullPointerException, whatever its settings (checked on a device, one
 * setting at a time). Reminders then use Android's default channel, so the
 * patient still gets them, with the default sound.
 */
async function channelFor({ alarm }: ReminderStyle): Promise<{ channelId: string | undefined; alarmProblem: string | null }> {
  try {
    await ensureReminderChannel();
  } catch (error) {
    logChannelFailure(REMINDER_CHANNEL_ID, error);
    return { channelId: undefined, alarmProblem: alarm ? describeNotificationError(error) : null };
  }
  if (!alarm) return { channelId: REMINDER_CHANNEL_ID, alarmProblem: null };
  try {
    await ensureAlarmChannel();
    return { channelId: ALARM_CHANNEL_ID, alarmProblem: null };
  } catch (error) {
    logChannelFailure(ALARM_CHANNEL_ID, error);
    // Never let the alarm option break reminders: fall back to normal ones.
    const reason = describeNotificationError(error);
    console.warn(`[carevia] alarm sound unavailable, using normal reminders: ${reason}`);
    return { channelId: REMINDER_CHANNEL_ID, alarmProblem: reason };
  }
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
  // Best effort: asking permission must not fail because a channel could not be made.
  await ensureReminderChannel().catch((error: unknown) => logChannelFailure(REMINDER_CHANNEL_ID, error));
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

async function cancelScheduledNotifications(): Promise<void> {
  const ids = await scheduledCareviaIds();
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

/** Removes every reminder and alarm Carevia scheduled (other apps' notifications are never touched). */
export async function cancelAllReminders(): Promise<void> {
  await cancelScheduledNotifications();
  await ringingAlarm?.cancelAll();
}

/**
 * Makes the phone's scheduled reminders match `planned` exactly: everything
 * Carevia scheduled before is cancelled, then the plan is scheduled again.
 * Stable identifiers mean a reminder is never duplicated.
 */
export interface SyncResult {
  count: number;
  /** Set when Alarm sound is on but this phone could not use it (normal reminders were set instead). */
  alarmProblem: string | null;
}

export async function syncReminders(planned: PlannedReminder[], style: ReminderStyle = { alarm: false }): Promise<SyncResult> {
  await cancelAllReminders();
  // Alarm sound in the Carevia app: Carevia's own alarm, which rings until answered.
  if (style.alarm && ringingAlarm) {
    await ringingAlarm.schedule(planned);
    return { count: planned.length, alarmProblem: null };
  }
  const { channelId, alarmProblem } = await channelFor(style);
  const alarm = style.alarm && !alarmProblem;
  await ensureDoseActions();

  for (const reminder of planned) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: {
        title: reminder.title,
        body: reminder.body,
        sound: 'default',
        priority: 'high',
        interruptionLevel: 'timeSensitive',
        // An alarm stays in the notification list until Taken, Skip or a tap.
        sticky: alarm,
        // Tapping a reminder opens Home (or, for a Premium demo call, the
        // simulated call screen). Only the Taken / Skip buttons mark doses.
        // Taken / Skip only on the patient's own reminders (a caregiver's have no dose ids).
        ...(reminder.doseIds.length > 0 ? { categoryIdentifier: DOSE_CATEGORY_ID } : {}),
        data: { url: '/', kind: reminder.kind, call: reminder.call, doseTime: reminder.doseTime, doseIds: reminder.doseIds },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireAt,
        ...(channelId ? { channelId } : {}),
      },
    });
  }
  return { count: planned.length, alarmProblem };
}

/**
 * A sample reminder in a few seconds, so the patient can check sound and appearance.
 * Returns why the alarm sound could not be used (a normal test reminder was sent), or null.
 */
export async function sendTestReminder(style: ReminderStyle = { alarm: false }): Promise<string | null> {
  if (style.alarm && ringingAlarm) {
    await ringingAlarm.ringTest();
    return null;
  }
  const { channelId, alarmProblem } = await channelFor(style);
  const alarm = style.alarm && !alarmProblem;
  await Notifications.scheduleNotificationAsync({
    identifier: `${REMINDER_ID_PREFIX}test:${Date.now()}`,
    content: {
      title: alarm ? 'Test alarm' : 'Test reminder',
      body: 'This is how Carevia will remind you about your medicines.',
      sound: 'default',
      priority: 'high',
      data: { url: '/', kind: 'test' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      ...(channelId ? { channelId } : {}),
    },
  });
  return alarmProblem;
}

/**
 * A one-off notice shown now (e.g. "Ammi added a new medicine"). Its id has
 * its own prefix, so re-planning reminders never removes it.
 */
export async function showNoticeNow(notice: { key: string; title: string; body: string }): Promise<void> {
  const { channelId } = await channelFor({ alarm: false });
  await Notifications.scheduleNotificationAsync({
    identifier: `carevia-notice:${notice.key}`,
    content: { title: notice.title, body: notice.body, sound: 'default', priority: 'high', data: { url: '/', kind: 'notice' } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      ...(channelId ? { channelId } : {}),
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

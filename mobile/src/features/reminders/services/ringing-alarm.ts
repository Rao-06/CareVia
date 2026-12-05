import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { PlannedReminder } from '../types';

/**
 * Carevia's own Android alarm (modules/carevia-alarm): rings at alarm volume,
 * repeating, until the patient presses Taken, Skip or Stop (at most 10
 * minutes). Only in the Carevia app itself: Expo Go and iOS do not have it,
 * and then null is returned and normal reminders are used.
 */
interface CareviaAlarmNative {
  schedule(alarms: NativeAlarm[]): Promise<number>;
  ringTest(seconds: number, title: string, body: string): Promise<void>;
  cancelAll(): Promise<void>;
  stop(id: string): Promise<void>;
  canRingOnTime(): boolean;
}

interface NativeAlarm {
  id: string;
  fireAt: number;
  title: string;
  body: string;
  /** Comma separated. */
  doseIds: string;
  doseTime: string;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<CareviaAlarmNative>('CareviaAlarm') : null;

export const ringingAlarm = native
  ? {
      schedule: (planned: PlannedReminder[]) =>
        native.schedule(
          planned.map((r) => ({
            id: r.id,
            fireAt: r.fireAt.getTime(),
            title: r.title,
            body: r.body,
            doseIds: r.doseIds.join(','),
            doseTime: r.doseTime,
          })),
        ),
      ringTest: () =>
        native.ringTest(5, 'Test alarm', 'This is how Carevia will ring for your medicines. Press Stop to silence it.'),
      cancelAll: () => native.cancelAll(),
      stop: (id: string) => native.stop(id),
    }
  : null;

/** Whether ringing alarms are possible on this phone (the Carevia app on Android). */
export const canRingAlarms = ringingAlarm !== null;

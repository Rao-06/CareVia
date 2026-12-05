import type { Medicine } from '@/features/medicines/types';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import type { MedicationSchedule } from '@/features/schedules/types';
import type { DoseAction, DoseRecord, ScheduledDose } from '@/types/dose';

/** Reminder notifications carry these buttons (the category is set in notification-scheduler). */
export const DOSE_CATEGORY_ID = 'carevia-dose';
export const DOSE_ACTION_TAKEN = 'carevia-dose-taken';
export const DOSE_ACTION_SKIP = 'carevia-dose-skip';

/** A Taken / Skip button pressed on a reminder, waiting for the app's data to load. */
export interface ReminderDoseAction {
  /** The notification, so it can be dismissed and handled only once. */
  notificationId: string;
  action: DoseAction;
  doseIds: string[];
  /** When the doses were planned (ISO): which day to look in. */
  doseTime: string;
}

/** The dose action a button means, or null for a plain tap. */
export function doseActionFor(actionIdentifier: string): DoseAction | null {
  if (actionIdentifier === DOSE_ACTION_TAKEN) return 'taken';
  if (actionIdentifier === DOSE_ACTION_SKIP) return 'skipped';
  return null;
}

/** Reads a button press from a notification's data. Null when it isn't a dose button. */
export function toReminderDoseAction(
  notificationId: string,
  actionIdentifier: string,
  data: Record<string, unknown> | null | undefined,
): ReminderDoseAction | null {
  const action = doseActionFor(actionIdentifier);
  if (!action || !data) return null;
  const doseIds = Array.isArray(data.doseIds) ? data.doseIds.filter((id): id is string => typeof id === 'string') : [];
  const doseTime = typeof data.doseTime === 'string' ? data.doseTime : null;
  if (doseIds.length === 0 || !doseTime || Number.isNaN(Date.parse(doseTime))) return null;
  return { notificationId, action, doseIds, doseTime };
}

/**
 * The doses a button applies to: those of the reminder that still exist and
 * are not marked yet (a dose marked in the app meanwhile is left as it is).
 */
export function dosesForReminderAction(
  request: ReminderDoseAction,
  schedules: MedicationSchedule[],
  medicinesById: Map<string, Medicine>,
  records: Map<string, DoseRecord>,
): ScheduledDose[] {
  const wanted = new Set(request.doseIds);
  return dosesForDay(new Date(request.doseTime), schedules, medicinesById, records).filter(
    (d) => wanted.has(d.id) && !d.record,
  );
}

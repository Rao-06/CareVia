import type { Medicine } from '@/features/medicines/types';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import type { MedicationSchedule } from '@/features/schedules/types';
import type { DoseRecord, ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

import { MAX_SCHEDULED_REMINDERS, REMINDER_ID_PREFIX, REMINDER_WINDOW_DAYS } from '../constants';
import type { PlannedReminder, ReminderSettings } from '../types';

export interface PlanInput {
  now: Date;
  schedules: MedicationSchedule[];
  medicinesById: Map<string, Medicine>;
  records: Map<string, DoseRecord>;
  settings: ReminderSettings;
  /** Whether this account may use call reminders (Premium). Defaults to false. */
  callsAllowed?: boolean;
}

function describeDose(d: ScheduledDose): string {
  const extra = [d.strength, d.doseAmount].filter(Boolean).join(', ');
  return extra ? `${d.medicineName} (${extra})` : d.medicineName;
}

/** Notification text. Names appear only if the patient turned that on. */
function doseText(doses: ScheduledDose[], time: string, settings: ReminderSettings) {
  const count = doses.length;
  if (settings.showMedicineNames) {
    return {
      title: `Time for your ${time} medicine${count > 1 ? 's' : ''}`,
      body: doses.map(describeDose).join('\n'),
    };
  }
  return {
    title: 'Time for your medicine',
    body:
      count === 1
        ? `You have a medicine to take at ${time}. Open Carevia to see it.`
        : `You have ${count} medicines to take at ${time}. Open Carevia to see them.`,
  };
}

function followUpText(doses: ScheduledDose[], time: string, settings: ReminderSettings) {
  return {
    title: `Have you taken your ${time} medicine${doses.length > 1 ? 's' : ''}?`,
    body: settings.showMedicineNames
      ? `${doses.map((d) => d.medicineName).join(', ')}. Open Carevia to mark it as taken or skipped.`
      : 'Open Carevia to mark it as taken or skipped.',
  };
}

/**
 * Works out which reminders should be scheduled right now.
 *
 * - One reminder per planned time (doses at the same time are grouped).
 * - Only doses that are not yet marked taken or skipped.
 * - An optional follow-up, only while the dose is still within its "due"
 *   window (it would make no sense after the dose already counts as missed).
 * - Only reminders in the future, for the next REMINDER_WINDOW_DAYS days,
 *   capped at MAX_SCHEDULED_REMINDERS (earliest first).
 *
 * - Premium demo call: when allowed and turned on, a first reminder is marked
 *   to open the simulated call screen. Follow-ups never ring.
 *
 * A reminder never changes a dose's status: only the patient's own record does.
 */
export function planReminders({
  now,
  schedules,
  medicinesById,
  records,
  settings,
  callsAllowed = false,
}: PlanInput): PlannedReminder[] {
  if (!settings.enabled) return [];
  const call = callsAllowed && settings.demoCallEnabled;

  const doses: ScheduledDose[] = [];
  for (let offset = 0; offset <= REMINDER_WINDOW_DAYS; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    doses.push(...dosesForDay(day, schedules, medicinesById, records));
  }

  const pending = doses.filter((d) => !d.record);
  const byTime = new Map<string, ScheduledDose[]>();
  for (const dose of pending) {
    const group = byTime.get(dose.scheduledAt) ?? [];
    group.push(dose);
    byTime.set(dose.scheduledAt, group);
  }

  const reminders: PlannedReminder[] = [];
  const nowMs = now.getTime();

  for (const [scheduledAt, group] of byTime) {
    const at = new Date(scheduledAt);
    const time = formatTime(at);
    const doseIds = group.map((d) => d.id);

    if (at.getTime() > nowMs) {
      reminders.push({
        id: `${REMINDER_ID_PREFIX}dose:${scheduledAt}`,
        kind: 'dose',
        fireAt: at,
        doseIds,
        doseTime: scheduledAt,
        call,
        ...doseText(group, time, settings),
      });
    }

    if (settings.followUpEnabled) {
      const followAt = new Date(at.getTime() + settings.followUpMinutes * 60_000);
      const stillDue = group.filter((d) => settings.followUpMinutes < d.dueWindowMinutes);
      if (followAt.getTime() > nowMs && stillDue.length > 0) {
        reminders.push({
          id: `${REMINDER_ID_PREFIX}follow-up:${scheduledAt}`,
          kind: 'follow-up',
          fireAt: followAt,
          doseIds: stillDue.map((d) => d.id),
          doseTime: scheduledAt,
          call: false,
          ...followUpText(stillDue, time, settings),
        });
      }
    }
  }

  return reminders.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, MAX_SCHEDULED_REMINDERS);
}

import type { ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

import { MAX_SCHEDULED_REMINDERS, REMINDER_ID_PREFIX } from '../constants';
import type { PlannedReminder, ReminderSettings } from '../types';

/** One person a caregiver helps, with their planned doses from today (shared by them). */
export interface CaredPerson {
  linkId: string;
  name: string;
  doses: ScheduledDose[];
}

/**
 * Reminders on a caregiver's phone: one at each of the person's planned dose
 * times that is not marked yet, e.g. "Time for Ammi's 9:00 PM medicine".
 * Medicine names appear only if "Show medicine names" is on. The caregiver
 * marks doses in Carevia (if allowed), so these reminders carry no Taken /
 * Skip buttons. A follow-up comes when it is turned on.
 */
export function planCareReminders(now: Date, people: CaredPerson[], settings: ReminderSettings): PlannedReminder[] {
  if (!settings.enabled) return [];
  const nowMs = now.getTime();
  const reminders: PlannedReminder[] = [];

  for (const person of people) {
    const first = person.name.split(' ')[0] || person.name;
    const byTime = new Map<string, ScheduledDose[]>();
    for (const dose of person.doses) {
      if (dose.record) continue;
      const group = byTime.get(dose.scheduledAt) ?? [];
      group.push(dose);
      byTime.set(dose.scheduledAt, group);
    }
    for (const [scheduledAt, group] of byTime) {
      const at = new Date(scheduledAt);
      const time = formatTime(at);
      const names = group.map((d) => [d.medicineName, d.doseAmount].filter(Boolean).join(' ')).join(', ');
      const body = settings.showMedicineNames
        ? `${names}. Please help ${first} take it, then mark it in Carevia.`
        : `Please help ${first} take their medicine, then mark it in Carevia.`;
      if (at.getTime() > nowMs) {
        reminders.push({
          id: `${REMINDER_ID_PREFIX}care:${person.linkId}:${scheduledAt}`,
          kind: 'dose',
          fireAt: at,
          // No dose ids: buttons on this phone would mark the caregiver's own doses.
          doseIds: [],
          doseTime: scheduledAt,
          call: false,
          title: `Time for ${first}'s ${time} medicine${group.length > 1 ? 's' : ''}`,
          body,
        });
      }
      if (settings.followUpEnabled) {
        const followAt = new Date(at.getTime() + settings.followUpMinutes * 60_000);
        if (followAt.getTime() > nowMs && group.some((d) => settings.followUpMinutes < d.dueWindowMinutes)) {
          reminders.push({
            id: `${REMINDER_ID_PREFIX}care-follow-up:${person.linkId}:${scheduledAt}`,
            kind: 'follow-up',
            fireAt: followAt,
            doseIds: [],
            doseTime: scheduledAt,
            call: false,
            title: `Has ${first} taken the ${time} medicine?`,
            body: 'Open Carevia to check and mark it.',
          });
        }
      }
    }
  }

  return reminders.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, MAX_SCHEDULED_REMINDERS);
}

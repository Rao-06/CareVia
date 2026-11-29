import type { DoseStatus } from '@/theme';
import type { ScheduledDose } from '@/types/dose';

/**
 * Status of one dose at time `now` (Module 6 rules).
 *
 * For a dose planned at time T with a "missed after" window of W minutes
 * (chosen by the patient in the medicine's schedule):
 *   1. If the patient recorded it        → 'taken' or 'skipped' (always wins).
 *   2. Else if now < T                   → 'upcoming'  (future doses are never missed).
 *   3. Else if now < T + W               → 'due'       (time to take it).
 *   4. Else                              → 'missed'    (window passed, nothing recorded).
 */
export function getDoseStatus(dose: ScheduledDose, now: Date): DoseStatus {
  if (dose.record) return dose.record.action;

  const scheduled = new Date(dose.scheduledAt).getTime();
  const current = now.getTime();

  if (current < scheduled) return 'upcoming';
  if (current < scheduled + dose.dueWindowMinutes * 60_000) return 'due';
  return 'missed';
}

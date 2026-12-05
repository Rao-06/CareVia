import type { ReminderDoseAction } from '../logic/reminder-actions';

/**
 * Taken / Skip presses on reminders. The root layout receives them (it
 * listens for notification responses, also the one that started the app);
 * the reminders provider records them once the medicines and schedules have
 * loaded. Each notification is handled once.
 */
const pending: ReminderDoseAction[] = [];
const handled = new Set<string>();
const listeners = new Set<() => void>();

export function queueReminderAction(request: ReminderDoseAction): void {
  const key = `${request.notificationId}|${request.action}`;
  if (handled.has(key)) return;
  handled.add(key);
  pending.push(request);
  listeners.forEach((l) => l());
}

/** Takes every waiting press (each is returned once). */
export function takeReminderActions(): ReminderDoseAction[] {
  return pending.splice(0, pending.length);
}

export function onReminderAction(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

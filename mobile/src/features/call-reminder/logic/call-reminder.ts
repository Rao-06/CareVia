import type { ScheduledDose } from '@/types/dose';

/**
 * Premium call reminders: DEMO ONLY.
 *
 * Today a "call" is a simulated call screen inside Carevia. It opens when a
 * dose reminder arrives while Carevia is open, or when the patient taps the
 * reminder. No phone call is placed and no server is involved.
 *
 * To add real calls later, a server-side calling service would ring the
 * patient's phone at the planned dose times (the server already knows the
 * schedules). The app would keep this screen for the in-app experience; the
 * notification data below ({ call, doseTime }) is the only contract between
 * the reminder planner and the call screen.
 */
export const CALL_CHANNEL = {
  kind: 'in_app_demo',
  isRealCall: false,
  label: 'Demo call (simulated)',
} as const;

/** How long the demo call rings before it counts as not answered. */
export const RING_TIMEOUT_MS = 45_000;

/**
 * Reads a notification's data. Returns the dose time only for a reminder
 * marked as a call with a valid time; anything else is ignored.
 */
export function callFromNotificationData(data: unknown): { doseTime: string } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.call !== true || d.kind !== 'dose' || typeof d.doseTime !== 'string') return null;
  if (Number.isNaN(Date.parse(d.doseTime))) return null;
  return { doseTime: d.doseTime };
}

function describeDose(d: Pick<ScheduledDose, 'medicineName' | 'strength' | 'doseAmount'>): string {
  const extra = [d.strength, d.doseAmount].filter(Boolean).join(', ');
  return extra ? `${d.medicineName} (${extra})` : d.medicineName;
}

export interface CallScript {
  /** Shown while ringing, where others may see the screen. Names only if the patient allows them. */
  ringing: string;
  /** Said after the patient answers: the patient's own medicine details, never advice. */
  greeting: string;
  medicines: string[];
  closing: string;
}

/**
 * The words of the demo call. Repeats only what the patient entered (name,
 * strength, amount, instructions). It never suggests a dose or a change.
 */
export function callScript(input: {
  time: string | null;
  pending: Pick<ScheduledDose, 'medicineName' | 'strength' | 'doseAmount' | 'instructions'>[];
  showMedicineNames: boolean;
}): CallScript {
  const { time, pending, showMedicineNames } = input;
  const plural = pending.length > 1 ? 's' : '';
  if (pending.length === 0) {
    return {
      ringing: time ? `Your ${time} medicine reminder` : 'Your medicine reminder',
      greeting: time
        ? `Hello, this is Carevia. Your ${time} medicines are already marked, so there is nothing to do now.`
        : 'Hello, this is Carevia. This is how a call reminder sounds. Nothing is due right now.',
      medicines: [],
      closing: 'Goodbye.',
    };
  }
  return {
    ringing:
      showMedicineNames && time
        ? `Time for your ${time} medicine${plural}: ${pending.map((d) => d.medicineName).join(', ')}`
        : time
          ? `Time for your ${time} medicine${plural}`
          : `Time for your medicine${plural}`,
    greeting: `Hello, this is Carevia with your medication reminder. ${time ? `It is time for your ${time} ` : 'It is time for your '}medicine${plural}:`,
    medicines: pending.map((d) => (d.instructions ? `${describeDose(d)}, ${d.instructions}` : describeDose(d))),
    closing: 'When you have taken it, please mark it as taken in Carevia. Goodbye.',
  };
}

/** "0:07", "1:23". */
export function formatCallDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

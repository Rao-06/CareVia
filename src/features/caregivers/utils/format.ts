import { formatLongDate, formatTime, toIsoDate } from '@/utils/date';

import { PERMISSION_INFO, PERMISSION_ORDER } from '../constants';
import type { CarePermissions } from '../types';

/** "12 December 2026 at 3:05 PM". */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${formatLongDate(toIsoDate(d))} at ${formatTime(d)}`;
}

/** Labels of the permissions that are turned on. */
export function allowedLabels(permissions: CarePermissions): string[] {
  return PERMISSION_ORDER.filter((k) => permissions[k]).map((k) => PERMISSION_INFO[k].label);
}

/** "ABC 123" — easier to read aloud than "ABC123". */
export function formatInviteCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** Message the patient can send through WhatsApp, SMS or email using the phone's share menu. */
export function inviteShareMessage(patientName: string, code: string, email: string, expiresAt: string): string {
  return (
    `${patientName} has invited you to help with their medicines on Carevia.\n\n` +
    `Invitation code: ${formatInviteCode(code)}\n` +
    `It works only for ${email} and expires on ${formatLongDate(toIsoDate(new Date(expiresAt)))}.\n\n` +
    'Open Carevia, go to Caregivers and choose "I have an invitation code".'
  );
}

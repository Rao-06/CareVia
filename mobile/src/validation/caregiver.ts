import type { CarePermissions } from '@/features/caregivers/types';

import { compactErrors, validateEmail, validateFullName, type FieldErrors } from './rules';

export interface InviteFormValues {
  caregiverName: string;
  caregiverEmail: string;
  relationship: string | null;
  permissions: CarePermissions;
}

/** The name rules, worded for someone else ("their name"). */
function caregiverNameError(name: string): string | null {
  const error = validateFullName(name);
  return error ? error.replace('your full name', 'their name').replace('Your name', 'The name') : null;
}

export type CaregiverDetailsValues = Pick<InviteFormValues, 'caregiverName' | 'relationship'>;

/** Editing a caregiver's name and relationship after the invitation. */
export function validateCaregiverDetails(values: CaregiverDetailsValues): FieldErrors<CaregiverDetailsValues> {
  return compactErrors<CaregiverDetailsValues>({ caregiverName: caregiverNameError(values.caregiverName), relationship: null });
}

/** `ownEmail` prevents patients from inviting themselves. */
export function makeInviteValidator(ownEmail: string) {
  return (values: InviteFormValues): FieldErrors<InviteFormValues> => {
    let caregiverEmail = validateEmail(values.caregiverEmail);
    if (!caregiverEmail && values.caregiverEmail.trim().toLowerCase() === ownEmail.trim().toLowerCase()) {
      caregiverEmail = 'This is your own email. Enter the email of the person you want to invite.';
    }
    return compactErrors<InviteFormValues>({
      caregiverName: caregiverNameError(values.caregiverName),
      caregiverEmail,
      relationship: null,
      permissions: null,
    });
  };
}

import type { CarePermissions } from '@/features/caregivers/types';

import { compactErrors, validateEmail, validateFullName, type FieldErrors } from './rules';

export interface InviteFormValues {
  caregiverName: string;
  caregiverEmail: string;
  relationship: string | null;
  permissions: CarePermissions;
}

/** `ownEmail` prevents patients from inviting themselves. */
export function makeInviteValidator(ownEmail: string) {
  return (values: InviteFormValues): FieldErrors<InviteFormValues> => {
    let caregiverEmail = validateEmail(values.caregiverEmail);
    if (!caregiverEmail && values.caregiverEmail.trim().toLowerCase() === ownEmail.trim().toLowerCase()) {
      caregiverEmail = 'This is your own email. Enter the email of the person you want to invite.';
    }
    const nameError = validateFullName(values.caregiverName);
    return compactErrors<InviteFormValues>({
      caregiverName: nameError
        ? nameError.replace('your full name', 'their name').replace('Your name', 'The name')
        : null,
      caregiverEmail,
      relationship: null,
      permissions: null,
    });
  };
}

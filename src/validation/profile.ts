import { PROFILE_LIMITS } from '@/features/profile/constants';
import type { BloodGroup, Gender } from '@/features/profile/types';
import { fromIsoDate, isValidIsoDate } from '@/utils/date';

import {
  compactErrors,
  validateEmail,
  validateFullName,
  validateMaxLength,
  validatePhone,
  type FieldErrors,
} from './rules';

export interface ProfileFormValues {
  avatarUri: string | null;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string | null;
  gender: Gender | null;
  address: string;
  bloodGroup: BloodGroup | null;
  allergies: string;
  notes: string;
}

const MAX_AGE_YEARS = 120;

export function validateDateOfBirth(value: string | null, today: Date = new Date()): string | null {
  if (!value) return 'Please choose your date of birth.';
  if (!isValidIsoDate(value)) return 'Please choose a valid date.';
  const date = fromIsoDate(value);
  if (date > today) return 'Your date of birth cannot be in the future.';
  const oldest = new Date(today.getFullYear() - MAX_AGE_YEARS, today.getMonth(), today.getDate());
  if (date < oldest) return 'Please check the year of your date of birth.';
  return null;
}

/** Required: name, email, phone, date of birth. Everything else is optional. */
export function validateProfileForm(values: ProfileFormValues): FieldErrors<ProfileFormValues> {
  return compactErrors<ProfileFormValues>({
    avatarUri: null,
    fullName: validateFullName(values.fullName),
    email: validateEmail(values.email),
    phone: validatePhone(values.phone),
    dateOfBirth: validateDateOfBirth(values.dateOfBirth),
    gender: null,
    address: validateMaxLength(values.address, PROFILE_LIMITS.address, 'Address'),
    bloodGroup: null,
    allergies: validateMaxLength(values.allergies, PROFILE_LIMITS.allergies, 'Allergies'),
    notes: validateMaxLength(values.notes, PROFILE_LIMITS.notes, 'Notes'),
  });
}

import type { ChipOption } from '@/components/ui';

import type { BloodGroup, Gender } from './types';

export const GENDER_OPTIONS: readonly ChipOption<Gender>[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const BLOOD_GROUP_OPTIONS: readonly ChipOption<BloodGroup>[] = (
  ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const
).map((value) => ({ value, label: value }));

export function genderLabel(gender: Gender | null): string | null {
  return GENDER_OPTIONS.find((o) => o.value === gender)?.label ?? null;
}

export const PROFILE_LIMITS = {
  address: 200,
  allergies: 300,
  notes: 500,
} as const;

import type { PatientProfile } from '../types';

/**
 * Personal details that count towards profile completion. Health information
 * is deliberately excluded: it is optional, and patients should never feel
 * pushed to share sensitive details to "complete" their profile.
 */
const COMPLETION_ITEMS: {
  label: string;
  isDone: (p: PatientProfile) => boolean;
}[] = [
  { label: 'Full name', isDone: (p) => p.fullName.trim().length > 0 },
  { label: 'Email address', isDone: (p) => p.email.trim().length > 0 },
  { label: 'Phone number', isDone: (p) => p.phone.trim().length > 0 },
  { label: 'Date of birth', isDone: (p) => p.dateOfBirth !== null },
  { label: 'Gender', isDone: (p) => p.gender !== null },
  { label: 'Address', isDone: (p) => p.address.trim().length > 0 },
  { label: 'Profile photo', isDone: (p) => p.avatarUri !== null },
];

export interface ProfileCompletion {
  done: number;
  total: number;
  /** 0 to 1. */
  ratio: number;
  missing: string[];
}

export function getProfileCompletion(profile: PatientProfile): ProfileCompletion {
  const missing = COMPLETION_ITEMS.filter((item) => !item.isDone(profile)).map((item) => item.label);
  const total = COMPLETION_ITEMS.length;
  const done = total - missing.length;
  return { done, total, ratio: done / total, missing };
}

/** First word of the patient's name, for greetings. */
export function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

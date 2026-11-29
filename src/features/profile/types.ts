import type { AuthUser } from '@/features/auth/types';

export type Gender = 'female' | 'male' | 'other' | 'prefer_not_to_say';

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

/**
 * Optional health details typed in by the patient. Carevia does not verify
 * them and never uses them to give medical advice.
 */
export interface PatientProvidedHealthInfo {
  bloodGroup: BloodGroup | null;
  allergies: string;
  notes: string;
}

export interface PatientProfile {
  userId: string;
  fullName: string;
  email: string;
  /** False until the backend confirms the address through a verification email. */
  emailVerified: boolean;
  phone: string;
  /** 'YYYY-MM-DD' or null when not provided yet. */
  dateOfBirth: string | null;
  gender: Gender | null;
  address: string;
  /** Local image URI chosen from the gallery, or null. Not uploaded anywhere yet. */
  avatarUri: string | null;
  health: PatientProvidedHealthInfo;
  /** ISO timestamp of the last save, or null if never edited. */
  updatedAt: string | null;
}

/** Fields the patient can change. */
export type ProfileUpdate = Omit<PatientProfile, 'userId' | 'emailVerified' | 'updatedAt'>;

export type ProfileDataMode = 'development-preview' | 'backend';

/** Contract for loading and saving profiles; the backend version will implement the same interface. */
export interface ProfileService {
  readonly mode: ProfileDataMode;
  /** Returns the profile for the signed-in user, creating it from account details if needed. */
  getProfile(user: AuthUser): Promise<PatientProfile>;
  updateProfile(userId: string, update: ProfileUpdate): Promise<PatientProfile>;
}

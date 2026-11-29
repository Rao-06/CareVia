import type { AuthUser } from '@/features/auth/types';

import type { PatientProfile, ProfileService, ProfileUpdate } from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT A DATABASE.
 *
 * Profiles are kept in memory only, for this app session. Nothing is written
 * to disk or sent anywhere, so health details cannot leak from storage — and
 * everything is lost when the app restarts. The backend (Module 10) will
 * replace this with an API-backed ProfileService.
 */

const SIMULATED_DELAY_MS = 400;
const profiles = new Map<string, PatientProfile>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function createFromAccount(user: AuthUser): PatientProfile {
  return {
    userId: user.id,
    fullName: user.fullName,
    email: user.email,
    emailVerified: false,
    phone: user.phone,
    dateOfBirth: null,
    gender: null,
    address: '',
    avatarUri: null,
    health: { bloodGroup: null, allergies: '', notes: '' },
    updatedAt: null,
  };
}

export const devPreviewProfileService: ProfileService = {
  mode: 'development-preview',

  async getProfile(user) {
    await wait(SIMULATED_DELAY_MS);
    let profile = profiles.get(user.id);
    if (!profile) {
      profile = createFromAccount(user);
      profiles.set(user.id, profile);
    }
    return profile;
  },

  async updateProfile(userId: string, update: ProfileUpdate) {
    await wait(SIMULATED_DELAY_MS);
    const current = profiles.get(userId);
    if (!current) throw new Error('Profile not found.');

    const emailChanged = update.email.trim().toLowerCase() !== current.email.toLowerCase();
    const next: PatientProfile = {
      ...current,
      ...update,
      email: update.email.trim(),
      // A changed address is never treated as verified.
      emailVerified: emailChanged ? false : current.emailVerified,
      updatedAt: new Date().toISOString(),
    };
    profiles.set(userId, next);
    return next;
  },
};

/**
 * Development-preview only: read a stored profile without creating one.
 * Used by the preview caregiver service (which plays the role of the server)
 * to share health details a patient has allowed. Not part of ProfileService:
 * with a backend, this lookup happens on the server.
 */
export function peekPreviewProfile(userId: string): PatientProfile | null {
  return profiles.get(userId) ?? null;
}

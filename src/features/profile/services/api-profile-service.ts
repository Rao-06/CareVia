import { apiRequest, photoFormData } from '@/services/api';

import type { PatientProfile, ProfileService } from '../types';

/** A photo still on the phone (not yet uploaded) — server photos are paths like "/profile/avatar?v=…". */
const isLocalPhoto = (uri: string) => !uri.startsWith('/');

/**
 * Profile stored on the Carevia backend. The server only ever returns the
 * signed-in patient's own profile. A new profile photo is uploaded first,
 * then the rest of the details are saved.
 */
export const apiProfileService: ProfileService = {
  mode: 'backend',

  getProfile() {
    return apiRequest<PatientProfile>('GET', '/profile');
  },

  async updateProfile(_userId, update) {
    if (update.avatarUri && isLocalPhoto(update.avatarUri)) {
      await apiRequest<PatientProfile>('PUT', '/profile/avatar', {
        form: photoFormData(update.avatarUri),
        timeoutMs: 60_000,
      });
    } else if (update.avatarUri === null) {
      await apiRequest<PatientProfile>('DELETE', '/profile/avatar');
    }
    const { avatarUri: _ignored, ...details } = update;
    return apiRequest<PatientProfile>('PUT', '/profile', { json: details });
  },
};

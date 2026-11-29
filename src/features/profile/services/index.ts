import { isBackendConfigured } from '@/services/api';

import type { ProfileService } from '../types';

import { apiProfileService } from './api-profile-service';
import { devPreviewProfileService } from './dev-preview-profile-service';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const profileService: ProfileService = isBackendConfigured() ? apiProfileService : devPreviewProfileService;

export { pickProfilePhoto, type PickPhotoResult } from './pick-profile-photo';

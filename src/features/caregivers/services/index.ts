import { isBackendConfigured } from '@/services/api';

import type { CareService } from '../types';

import { apiCareService } from './api-care-service';
import { devPreviewCareService } from './dev-preview-care-service';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const careService: CareService = isBackendConfigured() ? apiCareService : devPreviewCareService;

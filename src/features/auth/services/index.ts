import { isBackendConfigured } from '@/services/api';

import type { AuthService } from '../types';

import { apiAuthService } from './api-auth-service';
import { devPreviewAuthService } from './dev-preview-auth-service';

/**
 * The AuthService the app uses: the real Carevia backend when
 * EXPO_PUBLIC_API_URL is set, otherwise the on-device development preview.
 */
export const authService: AuthService = isBackendConfigured() ? apiAuthService : devPreviewAuthService;

import { isBackendConfigured } from '@/services/api';

import type { PlanService } from '../types';

import { apiPlanService } from './api-plan-service';
import { devPreviewPlanService } from './dev-preview-plan-service';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const planService: PlanService = isBackendConfigured() ? apiPlanService : devPreviewPlanService;

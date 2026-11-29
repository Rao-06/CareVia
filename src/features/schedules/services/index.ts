import { isBackendConfigured } from '@/services/api';

import type { DoseLogService, ScheduleService } from '../types';

import { apiDoseLogService, apiScheduleService } from './api-schedule-services';
import { devPreviewDoseLogService } from './dev-preview-dose-log-service';
import { devPreviewScheduleService } from './dev-preview-schedule-service';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const scheduleService: ScheduleService = isBackendConfigured() ? apiScheduleService : devPreviewScheduleService;
export const doseLogService: DoseLogService = isBackendConfigured() ? apiDoseLogService : devPreviewDoseLogService;

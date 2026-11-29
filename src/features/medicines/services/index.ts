import { isBackendConfigured } from '@/services/api';

import type { MedicineService } from '../types';

import { apiMedicineService } from './api-medicine-service';
import { devPreviewMedicineService } from './dev-preview-medicine-service';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const medicineService: MedicineService = isBackendConfigured() ? apiMedicineService : devPreviewMedicineService;

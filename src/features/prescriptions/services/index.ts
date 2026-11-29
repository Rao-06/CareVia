import { isBackendConfigured } from '@/services/api';

import type { PrescriptionReader, PrescriptionService } from '../types';

import { apiPrescriptionReader, apiPrescriptionService } from './api-prescription-services';
import { devPreviewPrescriptionService } from './dev-preview-prescription-service';
import { unavailablePrescriptionReader } from './unavailable-reader';

/** The Carevia backend when EXPO_PUBLIC_API_URL is set, otherwise the on-device preview. */
export const prescriptionService: PrescriptionService = isBackendConfigured()
  ? apiPrescriptionService
  : devPreviewPrescriptionService;

/**
 * Automatic reader. With the backend, the server reads the photo with its AI
 * service (if the server has one switched on). Without it, reading is unavailable.
 */
export const prescriptionReader: PrescriptionReader = isBackendConfigured()
  ? apiPrescriptionReader
  : unavailablePrescriptionReader;

export { pickPrescriptionPhoto, type PhotoSource, type PickPhotoResult } from './pick-prescription-photo';

import { ApiError, apiRequest, photoFormData } from '@/services/api';

import type {
  Prescription,
  PrescriptionExtraction,
  PrescriptionReader,
  PrescriptionService,
  ReadResult,
} from '../types';

/**
 * Prescriptions on the Carevia backend. The photo is uploaded once when the
 * prescription is saved and is then only served to the signed-in patient.
 */
export const apiPrescriptionService: PrescriptionService = {
  mode: 'backend',

  list() {
    return apiRequest<Prescription[]>('GET', '/prescriptions');
  },

  create(_userId, input) {
    return apiRequest<Prescription>('POST', '/prescriptions', {
      form: photoFormData(input.imageUri, {
        doctorName: input.doctorName,
        issuedDate: input.issuedDate,
        notes: input.notes,
      }),
      timeoutMs: 90_000,
    });
  },

  setExtraction(_userId, id, extraction) {
    return apiRequest<Prescription>('PUT', `/prescriptions/${encodeURIComponent(id)}/extraction`, { json: extraction });
  },

  setCandidateStatus(_userId, id, candidateId, status, medicineId) {
    return apiRequest<Prescription>(
      'PATCH',
      `/prescriptions/${encodeURIComponent(id)}/candidates/${encodeURIComponent(candidateId)}`,
      { json: { status, medicineId } },
    );
  },

  async remove(_userId, id) {
    await apiRequest<void>('DELETE', `/prescriptions/${encodeURIComponent(id)}`);
  },
};

const READ_FAILED = 'The photo could not be read. Please try again, or add the medicines yourself.';

/**
 * Automatic reading on the server (AI). The server keeps the AI key; the app
 * only asks it to read a photo it already holds. Results still go through the
 * patient's review before anything is added.
 */
export const apiPrescriptionReader: PrescriptionReader = {
  available: true,

  async read(prescription): Promise<ReadResult> {
    try {
      return await apiRequest<
        { status: 'ok'; extraction: PrescriptionExtraction } | { status: 'failed'; message: string }
      >('POST', `/prescriptions/${encodeURIComponent(prescription.id)}/read`, {
        timeoutMs: 150_000,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'reader_unavailable')
        return { status: 'unavailable', message: error.message };
      if (error instanceof ApiError && error.code === 'premium_required')
        return { status: 'premium_required', message: error.message };
      // Too many readings in an hour: the server says how long to wait.
      if (error instanceof ApiError && error.status === 429) return { status: 'failed', message: error.message };
      return {
        status: 'failed',
        message: error instanceof ApiError && error.status === 0 ? error.message : READ_FAILED,
      };
    }
  },
};

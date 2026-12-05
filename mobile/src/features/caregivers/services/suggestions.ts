import { ApiError, apiRequest, photoFormData } from '@/services/api';

import { CareError, type CareSuggestion, type MedicineSuggestionInput } from '../types';

/**
 * Caregiver suggestions (Carevia server only). A caregiver suggests a medicine
 * or sends a prescription photo; the patient keeps or removes it. The server
 * checks every rule: only an active caregiver with "See my medicines" can
 * suggest, and only the patient can decide.
 */

async function call<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new CareError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.');
  }
}

const id = (value: string) => encodeURIComponent(value);

// Caregiver side
export const suggestMedicine = (linkId: string, input: MedicineSuggestionInput) =>
  call(() => apiRequest<CareSuggestion>('POST', `/care/caring/${id(linkId)}/suggestions/medicine`, { json: { input } }));

export const sendPrescriptionPhoto = (linkId: string, imageUri: string, notes: string | null) =>
  call(() =>
    apiRequest<CareSuggestion>('POST', `/care/caring/${id(linkId)}/suggestions/prescription`, {
      form: photoFormData(imageUri, { notes }),
    }),
  );

export const listMySuggestions = (linkId: string) =>
  call(() => apiRequest<CareSuggestion[]>('GET', `/care/caring/${id(linkId)}/suggestions`));

// Patient side
export const listPendingSuggestions = () => call(() => apiRequest<CareSuggestion[]>('GET', '/care/suggestions'));

export const keepSuggestion = (suggestionId: string) =>
  call(() => apiRequest<{ kind: 'medicine' | 'prescription'; id: string }>('POST', `/care/suggestions/${id(suggestionId)}/keep`));

export const removeSuggestion = (suggestionId: string) =>
  call(() => apiRequest<void>('POST', `/care/suggestions/${id(suggestionId)}/remove`));

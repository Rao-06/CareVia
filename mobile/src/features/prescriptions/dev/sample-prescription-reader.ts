import type { MedicineCandidate, PrescriptionReader } from '../types';

/**
 * ⚠️ DEVELOPMENT SAMPLE RESULTS — NOT A REAL READING OF THE PHOTO.
 *
 * Returns the same made-up medicines whatever photo is used, so the review
 * flow (confidence flags, editing, confirming, skipping) can be tested before
 * the backend AI reader exists. Only offered in development builds (__DEV__)
 * and always labelled "Sample results" on screen.
 *
 * Instructions are placeholders, never invented dosing advice.
 */

const SAMPLE_INSTRUCTIONS = 'Sample text – check your prescription';

function candidate(id: string, partial: Omit<MedicineCandidate, 'id' | 'status' | 'medicineId'>): MedicineCandidate {
  return { id, status: 'pending', medicineId: null, ...partial };
}

export const samplePrescriptionReader: PrescriptionReader = {
  available: true,
  async read() {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return {
      status: 'ok',
      extraction: {
        source: 'sample',
        extractedAt: new Date().toISOString(),
        doctorName: { value: 'Sample Clinic', confidence: 'high' },
        issuedDate: { value: null, confidence: 'unreadable' },
        warnings: ['Sample results: these medicines were not read from your photo.'],
        candidates: [
          candidate('sample-1', {
            name: { value: 'Sample Medicine A', confidence: 'high' },
            strength: { value: '500 mg', confidence: 'high' },
            form: { value: 'tablet', confidence: 'high' },
            doseAmount: { value: '1 tablet', confidence: 'low' },
            instructions: { value: SAMPLE_INSTRUCTIONS, confidence: 'low' },
          }),
          candidate('sample-2', {
            name: { value: 'Sample Medicine B', confidence: 'low' },
            strength: { value: null, confidence: 'unreadable' },
            form: { value: 'capsule', confidence: 'low' },
            doseAmount: { value: null, confidence: 'unreadable' },
            instructions: { value: null, confidence: 'unreadable' },
          }),
          candidate('sample-3', {
            name: { value: 'Sample Syrup C', confidence: 'high' },
            strength: { value: '5 ml', confidence: 'low' },
            form: { value: 'liquid', confidence: 'high' },
            doseAmount: { value: null, confidence: 'unreadable' },
            instructions: { value: SAMPLE_INSTRUCTIONS, confidence: 'low' },
          }),
        ],
      },
    };
  },
};

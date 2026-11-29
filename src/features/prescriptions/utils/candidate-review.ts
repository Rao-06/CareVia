import { EMPTY_MEDICINE_FORM } from '@/features/medicines/components/medicine-form';
import type { FieldErrors } from '@/validation/rules';
import type { MedicineFormValues } from '@/validation/medicine';

import type { ExtractedField, MedicineCandidate, Prescription } from '../types';

export const LOW_CONFIDENCE_WARNING = 'Please check: this was hard to read. Compare it with your prescription.';
export const UNREADABLE_WARNING = 'Could not be read. Enter it from your prescription, or leave it empty if not shown.';

function warningFor(field: ExtractedField<unknown>): string | undefined {
  if (field.confidence === 'low') return LOW_CONFIDENCE_WARNING;
  if (field.confidence === 'unreadable') return UNREADABLE_WARNING;
  return undefined;
}

/** Number of fields on a candidate that need the patient's attention. */
export function countFlaggedFields(c: MedicineCandidate): number {
  return [c.name, c.strength, c.form, c.doseAmount, c.instructions].filter((f) => f.confidence !== 'high').length;
}

/**
 * Prefills the medicine form from an extracted candidate (or a blank form for
 * a manual entry), plus "Please check" warnings for every uncertain field.
 * Uncertain values are shown — never silently dropped or "corrected".
 */
export function buildReviewForm(
  prescription: Prescription,
  candidate: MedicineCandidate | null,
): { values: MedicineFormValues; warnings: FieldErrors<MedicineFormValues> } {
  const prescribedBy = prescription.doctorName ?? '';
  if (!candidate) {
    return { values: { ...EMPTY_MEDICINE_FORM, prescribedBy }, warnings: {} };
  }

  const values: MedicineFormValues = {
    ...EMPTY_MEDICINE_FORM,
    name: candidate.name.value ?? '',
    strength: candidate.strength.value ?? '',
    form: candidate.form.value,
    doseAmount: candidate.doseAmount.value ?? '',
    instructions: candidate.instructions.value ?? '',
    prescribedBy,
    startDate: prescription.issuedDate,
  };

  const warnings: FieldErrors<MedicineFormValues> = {};
  const entries: [keyof MedicineFormValues, ExtractedField<unknown>][] = [
    ['name', candidate.name],
    ['strength', candidate.strength],
    ['form', candidate.form],
    ['doseAmount', candidate.doseAmount],
    ['instructions', candidate.instructions],
  ];
  for (const [key, field] of entries) {
    const warning = warningFor(field);
    if (warning) warnings[key] = warning;
  }
  return { values, warnings };
}

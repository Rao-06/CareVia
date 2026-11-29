import { MEDICINE_LIMITS } from '@/features/medicines/constants';
import type { MedicineForm } from '@/features/medicines/types';
import { fromIsoDate } from '@/utils/date';

import { compactErrors, validateMaxLength, type FieldErrors } from './rules';

export interface MedicineFormValues {
  name: string;
  strength: string;
  form: MedicineForm | null;
  doseAmount: string;
  instructions: string;
  reason: string;
  prescribedBy: string;
  startDate: string | null;
  endDate: string | null;
  notes: string;
}

function validateMedicineName(value: string): string | null {
  const name = value.trim();
  if (!name) return 'Please enter the medicine name.';
  if (name.length < 2) return 'The medicine name must be at least 2 characters.';
  return validateMaxLength(name, MEDICINE_LIMITS.name, 'Medicine name');
}

function validateDates(start: string | null, end: string | null): string | null {
  if (start && end && fromIsoDate(end) < fromIsoDate(start)) {
    return 'The end date cannot be before the start date.';
  }
  return null;
}

/**
 * Only the name and form are required: many labels do not show every detail,
 * and Carevia must never fill gaps with guessed dosage information.
 */
export function validateMedicineForm(values: MedicineFormValues): FieldErrors<MedicineFormValues> {
  return compactErrors<MedicineFormValues>({
    name: validateMedicineName(values.name),
    strength: validateMaxLength(values.strength, MEDICINE_LIMITS.strength, 'Strength'),
    form: values.form ? null : 'Please choose the type of medicine.',
    doseAmount: validateMaxLength(values.doseAmount, MEDICINE_LIMITS.doseAmount, 'Amount per dose'),
    instructions: validateMaxLength(values.instructions, MEDICINE_LIMITS.instructions, 'Instructions'),
    reason: validateMaxLength(values.reason, MEDICINE_LIMITS.reason, 'Reason'),
    prescribedBy: validateMaxLength(values.prescribedBy, MEDICINE_LIMITS.prescribedBy, 'Prescribed by'),
    startDate: null,
    endDate: validateDates(values.startDate, values.endDate),
    notes: validateMaxLength(values.notes, MEDICINE_LIMITS.notes, 'Notes'),
  });
}

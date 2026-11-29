import type { ChipOption, IconName } from '@/components/ui';

import type { MedicineForm } from './types';

export const MEDICINE_FORM_OPTIONS: readonly ChipOption<MedicineForm>[] = [
  { value: 'tablet', label: 'Tablet' },
  { value: 'capsule', label: 'Capsule' },
  { value: 'liquid', label: 'Liquid / syrup' },
  { value: 'injection', label: 'Injection' },
  { value: 'drops', label: 'Drops' },
  { value: 'inhaler', label: 'Inhaler' },
  { value: 'cream', label: 'Cream / ointment' },
  { value: 'patch', label: 'Patch' },
  { value: 'other', label: 'Other' },
];

export const MEDICINE_FORM_ICONS: Record<MedicineForm, IconName> = {
  tablet: 'ellipse-outline',
  capsule: 'medical-outline',
  liquid: 'flask-outline',
  injection: 'fitness-outline',
  drops: 'eyedrop-outline',
  inhaler: 'cloud-outline',
  cream: 'color-fill-outline',
  patch: 'bandage-outline',
  other: 'medkit-outline',
};

export function medicineFormLabel(form: MedicineForm): string {
  return MEDICINE_FORM_OPTIONS.find((o) => o.value === form)?.label ?? 'Other';
}

export const MEDICINE_LIMITS = {
  name: 100,
  strength: 50,
  doseAmount: 60,
  instructions: 300,
  reason: 120,
  prescribedBy: 80,
  notes: 500,
} as const;

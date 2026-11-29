import { router } from 'expo-router';
import { useCallback } from 'react';

import { GlassHeader, IconButton } from '@/components/ui';

import { EMPTY_MEDICINE_FORM, MedicineForm } from '../components/medicine-form';
import { useMedicines } from '../context/medicines-provider';
import type { Medicine } from '../types';

export function AddMedicineScreen() {
  const { medicines, add } = useMedicines();

  // After saving, replace this screen with the new medicine's details.
  const onSaved = useCallback(
    (medicine: Medicine) =>
      router.replace({
        pathname: '/medicine/[id]',
        params: { id: medicine.id },
      }),
    [],
  );

  return (
    <MedicineForm
      header={
        <GlassHeader
          title="Add Medicine"
          subtitle="Fields marked * are required"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }
      initialValues={EMPTY_MEDICINE_FORM}
      submitLabel="Save medicine"
      onSubmit={add}
      onSaved={onSaved}
      otherActiveNames={medicines.filter((m) => m.status === 'active').map((m) => m.name)}
    />
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { EmptyState, GlassButton, GlassHeader, IconButton, LoadingState, Screen } from '@/components/ui';

import { MedicineForm, medicineToFormValues } from '../components/medicine-form';
import { useMedicines } from '../context/medicines-provider';
import type { MedicineInput } from '../types';

export function EditMedicineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, medicines, getById, update } = useMedicines();
  const medicine = getById(id);

  const onSubmit = useCallback((input: MedicineInput) => update(id, input), [id, update]);
  const onSaved = useCallback(() => router.back(), []);

  const header = (
    <GlassHeader
      title="Edit Medicine"
      subtitle="Fields marked * are required"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading medicine…" />
      </Screen>
    );
  }

  if (!medicine) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Medicine not found"
          message="This medicine may have been deleted."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  return (
    <MedicineForm
      header={header}
      initialValues={medicineToFormValues(medicine)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
      onSaved={onSaved}
      otherActiveNames={medicines.filter((m) => m.status === 'active' && m.id !== medicine.id).map((m) => m.name)}
    />
  );
}

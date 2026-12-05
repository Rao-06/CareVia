import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { GlassHeader, IconButton, NoticeBanner } from '@/components/ui';
import { EMPTY_MEDICINE_FORM, MedicineForm } from '@/features/medicines/components/medicine-form';

import { suggestMedicine } from '../services/suggestions';

/**
 * A caregiver suggests a medicine for the person they help. Nothing is added
 * to that person's medicines until they keep it.
 */
export function SuggestMedicineScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const who = name || 'They';

  const onSubmit = useCallback((input: Parameters<typeof suggestMedicine>[1]) => suggestMedicine(id, input), [id]);
  const onSaved = useCallback(() => router.back(), []);

  return (
    <MedicineForm
      header={
        <GlassHeader
          title="Suggest a medicine"
          subtitle={name ? `For ${name}` : undefined}
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }
      intro={
        <NoticeBanner
          tone="info"
          title="Waits for approval"
          message={`${who} will see this medicine and decide to keep or remove it. It is not added until they keep it.`}
        />
      }
      initialValues={EMPTY_MEDICINE_FORM}
      submitLabel="Send for approval"
      onSubmit={onSubmit}
      onSaved={onSaved}
      otherActiveNames={[]}
    />
  );
}

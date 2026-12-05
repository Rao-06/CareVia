import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState, GlassButton, GlassHeader, IconButton, LoadingState, NoticeBanner, Screen } from '@/components/ui';
import { MedicineForm } from '@/features/medicines/components/medicine-form';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import type { MedicineInput } from '@/features/medicines/types';
import { spacing } from '@/theme';

import { PhotoViewer } from '../components/photo-viewer';
import { usePrescriptions } from '../context/prescriptions-provider';
import { buildReviewForm } from '../utils/candidate-review';

const CONFIRMATION = 'I have checked these details against my prescription.';

/**
 * Adds one medicine from a prescription: either a found medicine (prefilled,
 * with uncertain fields flagged) or a blank entry the patient types in while
 * looking at the photo. Saving always requires the patient's confirmation.
 */
export function AddFromPrescriptionScreen() {
  const { id, candidate: candidateId } = useLocalSearchParams<{
    id: string;
    candidate?: string;
  }>();
  const { state, getById, setCandidateStatus } = usePrescriptions();
  const { medicines, add } = useMedicines();
  const [photoOpen, setPhotoOpen] = useState(false);

  const prescription = getById(id);
  const candidate = candidateId
    ? (prescription?.extraction?.candidates.find((c) => c.id === candidateId) ?? null)
    : null;
  // Decided once when the screen opens: saving here marks the item "added",
  // and that must not swap the form out before it closes the screen.
  const [openedAlreadyAdded] = useState(() => candidate?.status === 'added');

  const linkCandidateId = candidate?.id ?? null;

  // Not wrapped in useCallback: the React Compiler memoizes it, and it is not an effect dependency.
  const onSubmit = async (input: MedicineInput) => {
    const medicine = await add(input, {
      source: 'prescription',
      prescriptionId: id,
    });
    if (linkCandidateId) {
      try {
        await setCandidateStatus(id, linkCandidateId, 'added', medicine.id);
      } catch {
        // The medicine is saved; the found item just stays "To review".
        // The duplicate-name warning will flag it if the patient tries again.
      }
    }
    return medicine;
  };
  // Next: how often and when. The schedule screen shows the prescription's
  // wording for reference; the patient chooses the times (or taps Cancel to
  // do it later and return to the review list).
  const onSaved = useCallback(
    (medicine: { id: string }) =>
      router.replace({ pathname: '/medicine/[id]/schedule', params: { id: medicine.id, fromPrescription: '1' } }),
    [],
  );

  const header = (
    <>
      <GlassHeader
        title={candidate ? 'Check and add' : 'Add from prescription'}
        subtitle="Fields marked * are required"
        left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        right={
          prescription ? (
            <IconButton
              icon="document-text-outline"
              accessibilityLabel="View prescription photo"
              onPress={() => setPhotoOpen(true)}
            />
          ) : undefined
        }
      />
      {prescription ? (
        <PhotoViewer uri={prescription.imageUri} visible={photoOpen} onClose={() => setPhotoOpen(false)} />
      ) : null}
    </>
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading…" />
      </Screen>
    );
  }
  if (!prescription || (candidateId && !candidate)) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Not found"
          message="This prescription or medicine could not be found."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }
  if (openedAlreadyAdded) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="checkmark-circle-outline"
          title="Already added"
          message="This medicine is already in your list."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const { values, warnings } = buildReviewForm(prescription, candidate);
  const isSample = prescription.extraction?.source === 'sample' && candidate !== null;

  const intro = (
    <View style={styles.intro}>
      {isSample ? (
        <NoticeBanner
          tone="warning"
          title="Sample results"
          message="These details are made-up examples, not read from your photo."
        />
      ) : null}
      <NoticeBanner
        tone={candidate ? 'warning' : 'info'}
        title={candidate ? 'Check every detail' : 'Copy from your prescription'}
        message={
          candidate
            ? 'Carevia read these details from your photo and may have made mistakes. Fix anything that does not match your prescription. Fields marked “Please check” were hard to read.'
            : 'Tap the document button at the top to see your photo. Enter details exactly as written. Carevia never suggests doses.'
        }
      />
    </View>
  );

  return (
    <MedicineForm
      header={header}
      intro={intro}
      initialValues={values}
      fieldWarnings={warnings}
      confirmationLabel={CONFIRMATION}
      allowSaveUnchanged={candidate !== null}
      submitLabel="Confirm and add"
      onSubmit={onSubmit}
      onSaved={onSaved}
      otherActiveNames={medicines.filter((m) => m.status === 'active').map((m) => m.name)}
    />
  );
}

const styles = StyleSheet.create({
  intro: {
    gap: spacing.sm,
  },
});

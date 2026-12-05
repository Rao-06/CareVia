import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  IconButton,
  InfoRow,
  LoadingState,
  NoticeBanner,
  ProgressBar,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { PlanBadge } from '@/features/plan/components/plan-badge';
import { PremiumRequiredNotice } from '@/features/plan/components/premium-required-notice';
import { usePlan } from '@/features/plan/context/plan-provider';
import { PREMIUM_REQUIRED_MESSAGES } from '@/features/plan/types';
import { MedicineCard } from '@/features/medicines/components/medicine-card';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { privateImage } from '@/services/api';
import { radius, spacing, useAppTheme } from '@/theme';

import { PhotoViewer } from '../components/photo-viewer';
import { usePrescriptions } from '../context/prescriptions-provider';
import { prescriptionDateLine, prescriptionTitle, reviewProgress } from '../utils/format';

type ReadState =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'premium'; text: string }
  | { kind: 'message'; tone: 'warning' | 'danger'; text: string };

export function PrescriptionDetailScreen() {
  const { colors } = useAppTheme();
  const { id, justAdded } = useLocalSearchParams<{ id: string; justAdded?: string }>();
  const plan = usePlan();
  const { state, getById, readMedicines, readerAvailable, remove } = usePrescriptions();
  const { medicines } = useMedicines();
  const prescription = getById(id);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [readState, setReadState] = useState<ReadState>({ kind: 'idle' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Straight after saving: confirm it and, on Premium, ask about reading it.
  const [justSaved] = useState(justAdded === '1');
  const [askToRead, setAskToRead] = useState(justAdded === '1');

  const header = (
    <GlassHeader
      title="Prescription"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading prescription…" />
      </Screen>
    );
  }
  if (!prescription) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Prescription not found"
          message="It may have been deleted."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const linked = medicines.filter((m) => m.prescriptionId === prescription.id);
  const canRead = plan.can('prescriptionReading');
  const planLoading = plan.state.status === 'loading';
  // Without a reader (development preview), "Yes" uses clearly marked sample results.
  const useSampleReader = !readerAvailable && __DEV__;
  const progress = reviewProgress(prescription);
  const goToReview = () =>
    router.push({
      pathname: '/prescription/[id]/review',
      params: { id: prescription.id },
    });
  const addManually = () =>
    router.push({
      pathname: '/prescription/[id]/add-medicine',
      params: { id: prescription.id },
    });

  const read = async (useSample: boolean) => {
    setReadState({ kind: 'reading' });
    const result = await readMedicines(prescription.id, { useSample });
    if (result.status === 'ok') {
      setReadState({ kind: 'idle' });
      goToReview();
    } else if (result.status === 'premium_required') {
      setReadState({ kind: 'premium', text: result.message });
    } else {
      setReadState({
        kind: 'message',
        tone: result.status === 'unavailable' ? 'warning' : 'danger',
        text: result.message,
      });
    }
  };

  const onDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await remove(prescription.id);
      setConfirmDelete(false);
      router.back();
    } catch {
      setDeleteError('The prescription could not be deleted. Please try again.');
      setConfirmDelete(false);
      setDeleting(false);
    }
  };

  return (
    <Screen header={header}>
      {justSaved && !planLoading && !canRead ? (
        <NoticeBanner
          tone="success"
          title="Prescription saved"
          message="It is kept in your prescriptions, where you can view or delete it at any time."
        />
      ) : null}
      <GlassCard>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel="Open the prescription photo"
          onPress={() => setPhotoOpen(true)}>
          <Image {...privateImage(prescription.imageUri)} style={styles.photo} contentFit="cover" />
          <View style={[styles.expand, { backgroundColor: colors.glassSurfaceStrong }]}>
            <Ionicons name="expand-outline" size={ICON_SIZE.sm} color={colors.primary} />
            <AppText variant="label" color="primary">
              View full photo
            </AppText>
          </View>
        </Pressable>
        <AppText variant="heading" color="primaryDeep" style={styles.title}>
          {prescriptionTitle(prescription)}
        </AppText>
        <AppText color="textSecondary">{prescriptionDateLine(prescription)}</AppText>
        {prescription.notes ? <InfoRow icon="create-outline" label="Notes" value={prescription.notes} /> : null}
      </GlassCard>

      <GlassCard>
        <SectionHeader title="Medicines on this prescription" />

        {prescription.extraction ? (
          <>
            {prescription.extraction.source === 'sample' ? (
              <NoticeBanner
                tone="warning"
                title="Sample results"
                message="These were not read from your photo. They are made-up examples for testing."
              />
            ) : null}
            <AppText>
              {progress && progress.reviewed < progress.total
                ? `${progress.total - progress.reviewed} of ${progress.total} found medicines still need your review.`
                : 'All found medicines have been reviewed.'}
            </AppText>
            {progress && progress.total > 0 ? (
              <ProgressBar
                progress={progress.reviewed / progress.total}
                accessibilityLabel={`${progress.reviewed} of ${progress.total} found medicines reviewed`}
              />
            ) : null}
            <GlassButton title="Review found medicines" onPress={goToReview} />
          </>
        ) : planLoading ? (
          <LoadingState message="Checking your plan…" />
        ) : !canRead ? (
          <PremiumRequiredNotice message={PREMIUM_REQUIRED_MESSAGES.prescriptionReading} />
        ) : (
          <>
            <PlanBadge code="premium" />
            <AppText color="textSecondary">
              Carevia can read the medicines from your photo. You always check each one before it is added.
            </AppText>
            {readerAvailable ? (
              <AppText variant="caption" color="textSecondary">
                To read it, your photo is sent securely from Carevia&apos;s server to an AI service (Anthropic). It is
                not used to give medical advice.
              </AppText>
            ) : null}
            <GlassButton
              title="Read medicines from photo"
              loading={readState.kind === 'reading'}
              icon={<Ionicons name="sparkles-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
              onPress={() => read(false)}
            />
            {readState.kind === 'reading' ? (
              <View
                style={[styles.reading, { backgroundColor: colors.primarySoft }]}
                accessible
                accessibilityLiveRegion="polite"
                accessibilityLabel="Reading your prescription. This can take up to a minute.">
                <ActivityIndicator color={colors.emerald} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Reading your prescription…</AppText>
                  <AppText variant="caption" color="textSecondary">
                    This can take up to a minute. You will check every medicine before it is added.
                  </AppText>
                </View>
              </View>
            ) : null}
            {!readerAvailable && __DEV__ ? (
              <GlassButton
                size="sm"
                title="Try with sample results (development)"
                variant="ghost"
                disabled={readState.kind === 'reading'}
                onPress={() => read(true)}
              />
            ) : null}
          </>
        )}

        {readState.kind === 'message' ? <NoticeBanner tone={readState.tone} message={readState.text} /> : null}
        {readState.kind === 'premium' ? <PremiumRequiredNotice message={readState.text} /> : null}

        <GlassButton
          title="Add a medicine yourself"
          variant="secondary"
          icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.primary} />}
          onPress={addManually}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">Added to your medicines ({linked.length})</AppText>
        {linked.length === 0 ? (
          <AppText color="textSecondary">No medicines from this prescription are in your list yet.</AppText>
        ) : (
          <View style={styles.list}>
            {linked.map((m) => (
              <MedicineCard
                key={m.id}
                medicine={m}
                onPress={() =>
                  router.push({
                    pathname: '/medicine/[id]',
                    params: { id: m.id },
                  })
                }
              />
            ))}
          </View>
        )}
      </GlassCard>

      {deleteError ? <NoticeBanner tone="danger" message={deleteError} /> : null}
      <GlassButton
        title="Delete prescription"
        variant="dangerGhost"
        icon={<Ionicons name="trash-outline" size={ICON_SIZE.md} color={colors.danger} />}
        onPress={() => setConfirmDelete(true)}
      />

      <PhotoViewer uri={prescription.imageUri} visible={photoOpen} onClose={() => setPhotoOpen(false)} />

      <GlassModal
        visible={askToRead && canRead && !prescription.extraction && readState.kind === 'idle'}
        title="Prescription saved"
        closeLabel="No, just keep it"
        onClose={() => setAskToRead(false)}
        actions={
          <GlassButton
            title={useSampleReader ? 'Yes, with sample results' : 'Yes, read the medicines'}
            icon={<Ionicons name="sparkles-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={() => {
              setAskToRead(false);
              read(useSampleReader);
            }}
          />
        }>
        <AppText variant="bodyStrong">
          Would you like Carevia to extract medicine information from this prescription?
        </AppText>
        <AppText color="textSecondary">
          You will check and correct every medicine before anything is added. Nothing is saved to your medicines
          automatically, and Carevia does not give medical advice.
        </AppText>
        {useSampleReader ? (
          <AppText variant="caption" color="textSecondary">
            Development preview: reading is not switched on, so made-up sample results are used for testing.
          </AppText>
        ) : (
          <AppText variant="caption" color="textSecondary">
            To read it, your photo is sent securely from Carevia&apos;s server to an AI service (Anthropic).
          </AppText>
        )}
        <AppText variant="caption" color="textSecondary">
          If you choose No, the photo stays saved. You can read it later from this page.
        </AppText>
      </GlassModal>

      <GlassModal
        visible={confirmDelete}
        title="Delete this prescription?"
        closeLabel="Keep it"
        onClose={() => setConfirmDelete(false)}
        actions={<GlassButton title="Delete" variant="danger" loading={deleting} onPress={onDelete} />}>
        <AppText>The photo and its details will be removed from Carevia.</AppText>
        {linked.length > 0 ? (
          <AppText color="textSecondary">
            The {linked.length} {linked.length === 1 ? 'medicine' : 'medicines'} you added from it will stay in your
            list.
          </AppText>
        ) : null}
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  reading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
  },
  photo: {
    width: '100%',
    height: 220,
    borderRadius: radius.md,
  },
  expand: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  list: {
    gap: spacing.md,
  },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ButtonRow,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { MedicineIcon } from '@/features/medicines/components/medicine-icon';
import { medicineFormLabel } from '@/features/medicines/constants';
import { radius, spacing, useAppTheme } from '@/theme';

import { PhotoViewer } from '../components/photo-viewer';
import { usePrescriptions } from '../context/prescriptions-provider';
import type { MedicineCandidate } from '../types';
import { countFlaggedFields } from '../utils/candidate-review';
import { describeReviewSummary, reviewSummary } from '../utils/format';

/**
 * Lists the medicines found on a prescription. Each must be checked and
 * confirmed ("Check and add"), or removed. Removing only keeps it out of the
 * patient's medicines; it can be put back. Nothing is added automatically.
 */
export function ReviewMedicinesScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, getById, setCandidateStatus } = usePrescriptions();
  const prescription = getById(id);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <GlassHeader
      title="Review medicines"
      subtitle="Check each one against your prescription"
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
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading…" />
      </Screen>
    );
  }
  if (!prescription || !prescription.extraction) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Nothing to review"
          message="No medicines have been read from this prescription."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const { extraction } = prescription;
  const summary = reviewSummary(prescription);

  const changeStatus = async (candidate: MedicineCandidate, status: 'pending' | 'skipped') => {
    setError(null);
    setBusyId(candidate.id);
    try {
      await setCandidateStatus(prescription.id, candidate.id, status, null);
    } catch {
      setError('That change could not be saved. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen header={header}>
      {extraction.source === 'sample' ? (
        <NoticeBanner
          tone="warning"
          title="Sample results"
          message="These medicines were not read from your photo. They are made-up examples for testing the review steps."
        />
      ) : null}

      <NoticeBanner
        tone="info"
        title="Nothing is added until you confirm it"
        message="Automatic reading can make mistakes. Compare every detail with your paper prescription. Items marked “Please check” were hard to read."
      />

      {summary && extraction.candidates.length > 0 ? (
        <AppText variant="bodyStrong" accessibilityLiveRegion="polite">
          {describeReviewSummary(summary)}
          {summary.toReview === 0 ? '. All found medicines are reviewed.' : ''}
        </AppText>
      ) : null}

      {extraction.warnings
        .filter(() => extraction.source !== 'sample')
        .map((w) => (
          <NoticeBanner key={w} tone="warning" message={w} />
        ))}

      {extraction.candidates.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No medicines found"
          message="No medicines could be read from this photo. You can add them yourself instead."
        />
      ) : (
        extraction.candidates.map((candidate) => {
          const flagged = countFlaggedFields(candidate);
          const details = [
            candidate.strength.value,
            candidate.form.value ? medicineFormLabel(candidate.form.value) : null,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <GlassCard key={candidate.id}>
              <View style={styles.titleRow}>
                <MedicineIcon form={candidate.form.value ?? 'other'} size={44} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" color={candidate.name.value ? 'text' : 'warning'}>
                    {candidate.name.value ?? 'Name could not be read'}
                  </AppText>
                  {details ? (
                    <AppText variant="caption" color="textSecondary">
                      {details}
                    </AppText>
                  ) : null}
                </View>
                <StatusPill status={candidate.status} />
              </View>

              {candidate.status === 'pending' && flagged > 0 ? (
                <View style={[styles.flagRow, { backgroundColor: colors.warningSoft }]}>
                  <Ionicons name="warning-outline" size={ICON_SIZE.sm} color={colors.warning} />
                  <AppText variant="label" color="warning">
                    {flagged} {flagged === 1 ? 'detail' : 'details'} to check
                  </AppText>
                </View>
              ) : null}

              {candidate.status === 'pending' ? (
                <ButtonRow>
                  <GlassButton
                    flex
                    title="Check and add"
                    onPress={() =>
                      router.push({
                        pathname: '/prescription/[id]/add-medicine',
                        params: {
                          id: prescription.id,
                          candidate: candidate.id,
                        },
                      })
                    }
                  />
                  <GlassButton
                    flex
                    title="Remove"
                    accessibilityLabel={`Remove ${candidate.name.value ?? 'this medicine'}: it is not on my prescription or is wrong`}
                    variant="outline"
                    loading={busyId === candidate.id}
                    onPress={() => changeStatus(candidate, 'skipped')}
                  />
                </ButtonRow>
              ) : candidate.status === 'added' && candidate.medicineId ? (
                <GlassButton
                  title="View in my medicines"
                  variant="outline"
                  size="sm"
                  onPress={() =>
                    router.push({
                      pathname: '/medicine/[id]',
                      params: { id: candidate.medicineId as string },
                    })
                  }
                />
              ) : candidate.status === 'skipped' ? (
                <GlassButton
                  title="Put it back"
                  variant="ghost"
                  size="sm"
                  align="start"
                  loading={busyId === candidate.id}
                  onPress={() => changeStatus(candidate, 'pending')}
                />
              ) : null}
            </GlassCard>
          );
        })
      )}

      {error ? <NoticeBanner tone="danger" message={error} /> : null}

      <GlassButton
        title="Add a medicine that was missed"
        variant="secondary"
        icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.primary} />}
        onPress={() =>
          router.push({
            pathname: '/prescription/[id]/add-medicine',
            params: { id: prescription.id },
          })
        }
      />
      <GlassButton title="Done" onPress={() => router.back()} />

      <PhotoViewer uri={prescription.imageUri} visible={photoOpen} onClose={() => setPhotoOpen(false)} />
    </Screen>
  );
}

function StatusPill({ status }: { status: MedicineCandidate['status'] }) {
  const { colors } = useAppTheme();
  const look = {
    pending: { label: 'To review', fg: colors.warning, bg: colors.warningSoft },
    added: { label: 'Added', fg: colors.success, bg: colors.successSoft },
    skipped: {
      label: 'Removed',
      fg: colors.textSecondary,
      bg: colors.surfaceMuted,
    },
  }[status];

  return (
    <View style={[styles.pill, { backgroundColor: look.bg }]} accessible accessibilityLabel={`Status: ${look.label}`}>
      <AppText variant="label" style={{ color: look.fg }}>
        {look.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
});

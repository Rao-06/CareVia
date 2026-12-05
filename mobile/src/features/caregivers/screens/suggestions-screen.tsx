import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  ICON_SIZE,
  IconButton,
  InfoRow,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { medicineFormLabel } from '@/features/medicines/constants';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { usePrescriptions } from '@/features/prescriptions/context/prescriptions-provider';
import { privateImage } from '@/services/api';
import { radius, spacing, useAppTheme } from '@/theme';
import { formatLongDate } from '@/utils/date';

import { toCareErrorMessage } from '../context/care-provider';
import { usePendingSuggestions } from '../hooks/use-pending-suggestions';
import { keepSuggestion, removeSuggestion } from '../services/suggestions';
import type { CareSuggestion } from '../types';

/**
 * The patient decides about what caregivers sent: Keep adds the medicine (or
 * the prescription photo) to their own records; Remove discards it.
 */
export function SuggestionsScreen() {
  const { colors } = useAppTheme();
  const { suggestions, loaded, reload } = usePendingSuggestions();
  const { reload: reloadMedicines } = useMedicines();
  const { reload: reloadPrescriptions } = usePrescriptions();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const decide = async (s: CareSuggestion, keep: boolean) => {
    setError(null);
    setDone(null);
    setBusy(s.id);
    try {
      if (keep) {
        const result = await keepSuggestion(s.id);
        if (result.kind === 'medicine') reloadMedicines();
        else reloadPrescriptions();
        setDone(
          result.kind === 'medicine'
            ? `${s.medicine?.name ?? 'The medicine'} was added to your medicines. Open it to set the times you take it.`
            : 'The prescription was added to your prescriptions.',
        );
      } else {
        await removeSuggestion(s.id);
        setDone('Removed. Nothing was added.');
      }
      reload();
    } catch (e) {
      setError(toCareErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <GlassHeader
      title="From your caregivers"
      subtitle="Keep or remove"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (!loaded) {
    return (
      <Screen header={header}>
        <LoadingState message="Loading…" />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      {done ? <NoticeBanner tone="success" message={done} /> : null}
      {error ? <NoticeBanner tone="danger" message={error} /> : null}
      {suggestions.length === 0 ? (
        <EmptyState icon="checkmark-done-outline" title="Nothing waiting" message="Your caregivers have not sent anything new." />
      ) : (
        suggestions.map((s) => (
          <GlassCard key={s.id}>
            <View style={styles.block}>
              <AppText variant="caption" color="textSecondary">
                {s.kind === 'medicine' ? 'Medicine' : 'Prescription photo'} from {s.caregiverName} ·{' '}
                {formatLongDate(s.createdAt.slice(0, 10))}
              </AppText>
              {s.kind === 'medicine' && s.medicine ? (
                <>
                  <AppText variant="heading">{s.medicine.name}</AppText>
                  <InfoRow
                    icon="medkit-outline"
                    label="Details"
                    value={[s.medicine.strength, medicineFormLabel(s.medicine.form), s.medicine.doseAmount].filter(Boolean).join(' · ')}
                  />
                  {s.medicine.instructions ? (
                    <InfoRow icon="information-circle-outline" label="Instructions" value={s.medicine.instructions} />
                  ) : null}
                </>
              ) : null}
              {s.kind === 'prescription' && s.photoUri ? (
                <Image
                  {...privateImage(s.photoUri)}
                  style={[styles.photo, { backgroundColor: colors.surfaceMuted }]}
                  contentFit="contain"
                  accessibilityLabel="Prescription photo"
                />
              ) : null}
              {s.notes ? <AppText>{s.notes}</AppText> : null}
              <View style={styles.row}>
                <GlassButton
                  flex
                  title="Keep"
                  loading={busy === s.id}
                  disabled={busy !== null}
                  icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                  onPress={() => decide(s, true)}
                />
                <GlassButton flex title="Remove" variant="outline" disabled={busy !== null} onPress={() => decide(s, false)} />
              </View>
            </View>
          </GlassCard>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  photo: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
  },
});

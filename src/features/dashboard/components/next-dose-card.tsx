import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassCard, ICON_SIZE, NoticeBanner } from '@/components/ui';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { radius, shadows, spacing, useAppTheme } from '@/theme';
import type { DoseAction } from '@/types/dose';
import { formatTime } from '@/utils/date';

import type { DoseWithStatus } from '../logic/daily-summary';

export interface NextDoseCardProps {
  next: DoseWithStatus | null;
  /** True when doses exist today but none are left to take. */
  allDone: boolean;
  /** Sample data cannot be marked. */
  readOnly?: boolean;
}

const HERO_COLORS = ['#064B3B', '#075943', '#0A6B51'] as const;

/**
 * The most prominent card on Home: what to take next, with one-tap actions.
 * "Taken" is only ever recorded here when the patient presses the button —
 * never because a reminder was delivered.
 */
export function NextDoseCard({ next, allDone, readOnly = false }: NextDoseCardProps) {
  const { colors } = useAppTheme();
  const { recordDose } = useSchedules();
  const [busy, setBusy] = useState<DoseAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!next) {
    return (
      <GlassCard style={styles.doneCard}>
        <View style={[styles.doneIcon, { backgroundColor: colors.successSoft }]}>
          <Ionicons name={allDone ? 'checkmark-done' : 'sunny-outline'} size={ICON_SIZE.lg} color={colors.success} />
        </View>
        <View style={styles.flex}>
          <AppText variant="heading">{allDone ? 'All done for today' : 'Nothing due right now'}</AppText>
          <AppText variant="caption" color="textSecondary">
            {allDone ? 'Every dose planned for today has been marked.' : 'Your next doses will appear here.'}
          </AppText>
        </View>
      </GlassCard>
    );
  }

  const { dose, status } = next;
  const time = formatTime(new Date(dose.scheduledAt));
  const isDue = status === 'due' || status === 'missed';
  const details = [dose.strength, dose.doseAmount].filter(Boolean).join(' · ');

  const record = async (action: DoseAction) => {
    setError(null);
    setBusy(action);
    try {
      await recordDose(dose, action);
    } catch {
      setError('That could not be saved. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.hero, { boxShadow: shadows.floating }]}>
      <LinearGradient
        colors={HERO_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        accessible
        accessibilityLabel={`Next medicine: ${dose.medicineName}${details ? `, ${details}` : ''}, at ${time}. ${isDue ? 'Due now' : 'Upcoming'}.`}
        style={styles.heroBody}>
        <View style={styles.headRow}>
          <View style={styles.eyebrow}>
            <View style={[styles.dot, { backgroundColor: isDue ? colors.warningAccent : '#8FE0C2' }]} />
            <AppText variant="label" style={styles.onDarkMuted}>
              {status === 'missed' ? 'Missed — still to mark' : isDue ? 'Due now' : 'Next medicine'}
            </AppText>
          </View>
          <View style={styles.timeChip}>
            <Ionicons name="time-outline" size={ICON_SIZE.sm} color="#FFFFFF" />
            <AppText variant="label" style={styles.onDark}>
              {time}
            </AppText>
          </View>
        </View>

        <View style={styles.mainRow}>
          <View style={styles.pillIcon}>
            <Ionicons name="medical" size={24} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <AppText variant="title" style={styles.onDark} numberOfLines={2}>
              {dose.medicineName}
            </AppText>
            {details ? (
              <AppText variant="body" style={styles.onDarkMuted}>
                {details}
              </AppText>
            ) : null}
          </View>
        </View>

        {dose.instructions ? (
          <AppText variant="caption" style={styles.onDarkMuted}>
            {dose.instructions}
          </AppText>
        ) : null}

        {isDue && !readOnly ? (
          <View style={styles.actions}>
            <HeroButton
              label={status === 'missed' ? 'I took it late' : 'Take'}
              icon="checkmark"
              filled
              loading={busy === 'taken'}
              disabled={busy !== null}
              onPress={() => record('taken')}
            />
            <HeroButton
              label="Skip"
              icon="play-skip-forward-outline"
              loading={busy === 'skipped'}
              disabled={busy !== null}
              onPress={() => record('skipped')}
            />
          </View>
        ) : null}
        {!isDue ? (
          <AppText variant="caption" style={styles.onDarkMuted}>
            You can mark it once it is due.
          </AppText>
        ) : null}
      </View>
      {error ? (
        <View style={styles.error}>
          <NoticeBanner tone="danger" message={error} />
        </View>
      ) : null}
    </View>
  );
}

function HeroButton({
  label,
  icon,
  filled = false,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  icon: 'checkmark' | 'play-skip-forward-outline';
  filled?: boolean;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const fg = filled ? colors.primary : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.heroButton,
        filled
          ? { backgroundColor: pressed ? '#E3F5EC' : '#FFFFFF' }
          : {
              borderColor: 'rgba(255,255,255,0.55)',
              borderWidth: 1,
              backgroundColor: pressed ? 'rgba(255,255,255,0.12)' : 'transparent',
            },
        {
          opacity: disabled && !loading ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Ionicons name={icon} size={ICON_SIZE.md} color={fg} />
      )}
      <AppText variant="bodyStrong" style={{ color: fg }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  heroBody: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  flex: {
    flex: 1,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pillIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  onDark: {
    color: '#FFFFFF',
  },
  onDarkMuted: {
    color: 'rgba(255,255,255,0.86)',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  heroButton: {
    flexGrow: 1,
    flexBasis: 120,
    minHeight: 48,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  error: {
    padding: spacing.md,
    paddingTop: 0,
  },
  doneCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  doneIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

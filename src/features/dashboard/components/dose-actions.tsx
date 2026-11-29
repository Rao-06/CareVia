import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, ButtonRow, GlassButton, ICON_SIZE, NoticeBanner } from '@/components/ui';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import type { DoseStatus } from '@/theme';
import { spacing, useAppTheme } from '@/theme';
import type { DoseAction, ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

export interface DoseActionsProps {
  dose: ScheduledDose;
  status: DoseStatus;
}

/**
 * The patient's own record of a dose. "Taken" is only ever set here, by the
 * patient pressing the button — never by a reminder being delivered.
 * Upcoming doses have no buttons yet; due and missed doses can be marked.
 */
export function DoseActions({ dose, status }: DoseActionsProps) {
  const { colors } = useAppTheme();
  const { recordDose, undoDose } = useSchedules();
  const [busy, setBusy] = useState<DoseAction | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: DoseAction | 'undo', action: () => Promise<void>) => {
    setError(null);
    setBusy(kind);
    try {
      await action();
    } catch {
      setError('That could not be saved. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (status === 'upcoming') return null;

  if (dose.record) {
    const verb = dose.record.action === 'taken' ? 'Marked as taken' : 'Marked as skipped';
    const by = dose.record.recordedBy.role === 'caregiver' ? ` by ${dose.record.recordedBy.name} (caregiver)` : '';
    return (
      <View style={styles.recorded}>
        <AppText variant="caption" color="textSecondary" style={styles.flex}>
          {verb}
          {by} at {formatTime(new Date(dose.record.recordedAt))}
        </AppText>
        <GlassButton
          title="Undo"
          variant="outline"
          size="sm"
          icon={<Ionicons name="arrow-undo-outline" size={ICON_SIZE.sm} color={colors.primary} />}
          loading={busy === 'undo'}
          onPress={() => run('undo', () => undoDose(dose.id))}
        />
        {error ? <NoticeBanner tone="danger" message={error} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.buttons}>
      <ButtonRow>
        <GlassButton
          title={status === 'missed' ? 'I took it late' : "I've taken it"}
          flex
          loading={busy === 'taken'}
          disabled={busy !== null}
          icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={() => run('taken', () => recordDose(dose, 'taken'))}
        />
        <GlassButton
          title="Skip"
          variant="outline"
          flex
          loading={busy === 'skipped'}
          disabled={busy !== null}
          onPress={() => run('skipped', () => recordDose(dose, 'skipped'))}
        />
      </ButtonRow>
      <AppText variant="caption" color="textSecondary">
        Only mark it as taken if you have actually taken it.
      </AppText>
      {error ? <NoticeBanner tone="danger" message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: {
    gap: spacing.sm,
  },
  recorded: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
});

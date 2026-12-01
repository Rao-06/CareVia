import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE, StatusBadge } from '@/components/ui';
import { getStatusStyle, spacing, useAppTheme } from '@/theme';
import { formatTime } from '@/utils/date';

import type { HistoryEntry } from '../types';
import { recordedLate } from '../utils/format';

export interface HistoryDoseRowProps {
  entry: HistoryEntry;
  onPress: () => void;
}

/** One past dose. Tapping it opens the details (and lets the patient correct the record). */
export function HistoryDoseRow({ entry, onPress }: HistoryDoseRowProps) {
  const { colors } = useAppTheme();
  const { dose, status } = entry;
  const time = formatTime(new Date(dose.scheduledAt));
  const statusStyle = getStatusStyle(status, colors);
  const statusLabel = statusStyle.label;
  const notes: string[] = [];
  if (dose.record?.recordedBy.role === 'caregiver') notes.push(`by ${dose.record.recordedBy.name} (caregiver)`);
  if (dose.record && recordedLate(dose.scheduledAt, dose.dueWindowMinutes, dose.record)) notes.push('marked later');
  if (entry.medicineRemoved) notes.push('medicine deleted');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${time}, ${dose.medicineName}. ${statusLabel}${notes.length ? `, ${notes.join(', ')}` : ''}.`}
      accessibilityHint="Opens the dose details"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderColor: colors.border },
        pressed && { backgroundColor: colors.primarySoft },
      ]}>
      <AppText variant="label" style={[styles.time, { color: colors.primaryDeep }]}>
        {time}
      </AppText>
      <View style={[styles.dot, { backgroundColor: statusStyle.accent }]} />
      <View style={styles.details}>
        <AppText variant="bodyStrong">{dose.medicineName}</AppText>
        {dose.strength || dose.doseAmount ? (
          <AppText variant="caption" color="textSecondary">
            {[dose.strength, dose.doseAmount].filter(Boolean).join(' · ')}
          </AppText>
        ) : null}
        <StatusBadge status={status} />
        {notes.length ? (
          <AppText variant="caption" color="textSecondary">
            {notes.join(' · ')}
          </AppText>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  time: {
    width: 70,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  details: {
    flex: 1,
    gap: spacing.xs,
  },
});

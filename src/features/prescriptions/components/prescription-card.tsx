import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { privateImage } from '@/services/api';
import { radius, shadows, spacing, useAppTheme } from '@/theme';

import type { Prescription } from '../types';
import { prescriptionDateLine, prescriptionTitle, reviewProgress } from '../utils/format';

export interface PrescriptionCardProps {
  prescription: Prescription;
  linkedMedicineCount: number;
  onPress: () => void;
}

/** Prescription list item: photo thumbnail, title, date and review status. */
export function PrescriptionCard({ prescription, linkedMedicineCount, onPress }: PrescriptionCardProps) {
  const { colors } = useAppTheme();
  const progress = reviewProgress(prescription);
  const status =
    progress && progress.reviewed < progress.total
      ? `${progress.total - progress.reviewed} to review`
      : `${linkedMedicineCount} ${linkedMedicineCount === 1 ? 'medicine' : 'medicines'} added`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${prescriptionTitle(prescription)}, ${prescriptionDateLine(prescription)}, ${status}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.primarySoft : colors.glassSurfaceStrong,
          borderColor: colors.glassBorder,
          boxShadow: shadows.surface,
        },
      ]}>
      <Image
        {...privateImage(prescription.imageUri)}
        style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}
        contentFit="cover"
        accessible={false}
      />
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {prescriptionTitle(prescription)}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {prescriptionDateLine(prescription)}
        </AppText>
        <View
          style={[
            styles.chip,
            { backgroundColor: progress && progress.reviewed < progress.total ? colors.warningSoft : colors.primarySoft },
          ]}>
          <AppText
            variant="label"
            style={styles.chipText}
            color={progress && progress.reviewed < progress.total ? 'warning' : 'primary'}>
            {status}
          </AppText>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  thumb: {
    width: 60,
    height: 76,
    borderRadius: radius.md,
  },
  text: {
    flex: 1,
    gap: 4,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
  },
});

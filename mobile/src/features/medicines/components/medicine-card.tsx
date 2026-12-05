import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { radius, shadows, spacing, useAppTheme } from '@/theme';
import { toIsoDate } from '@/utils/date';

import { medicineFormLabel } from '../constants';
import type { Medicine } from '../types';
import { medicineCourse } from '../utils/course';

import { CourseChip } from './course-chip';

import { MedicineIcon } from './medicine-icon';

export interface MedicineCardProps {
  medicine: Medicine;
  onPress: () => void;
  /** Short schedule summary, e.g. "Every day · 8:00 AM". */
  scheduleLine?: string;
}

/**
 * One medicine in the list: type icon, name, strength and form, amount per
 * dose, its schedule, and where it is in its course when that matters
 * (stopped, not started yet, "Day 3 of 7", or ended).
 */
export function MedicineCard({ medicine, onPress, scheduleLine }: MedicineCardProps) {
  const { colors } = useAppTheme();
  const stopped = medicine.status === 'stopped';
  const subtitle = [medicine.strength, medicineFormLabel(medicine.form)].filter(Boolean).join(' · ');
  const course = medicineCourse(medicine, toIsoDate(new Date()));
  // "Ongoing" is the usual case: no chip for it, to keep the list calm.
  const showCourse = course.phase !== 'ongoing';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${medicine.name}, ${subtitle}${showCourse ? `, ${course.label}` : ''}${scheduleLine && !stopped ? `, ${scheduleLine}` : ''}`}
      accessibilityHint="Opens the medicine details"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? '#F3FBF7' : colors.glassSurfaceStrong,
          borderColor: colors.glassBorder,
          boxShadow: shadows.surface,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}>
      <MedicineIcon form={medicine.form} status={medicine.status} />
      <View style={styles.text}>
        <AppText variant="bodyStrong" color={stopped ? 'textSecondary' : 'text'} numberOfLines={2}>
          {medicine.name}
        </AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={2}>
          {[subtitle, medicine.doseAmount ? `${medicine.doseAmount} per dose` : null].filter(Boolean).join(' · ')}
        </AppText>
        {showCourse ? (
          <View style={styles.courseChip}>
            <CourseChip course={course} />
          </View>
        ) : null}
        {!stopped && scheduleLine ? (
          <View style={[styles.chip, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="alarm-outline" size={14} color={colors.primary} />
            <AppText variant="label" color="primary" numberOfLines={1} style={styles.chipText}>
              {scheduleLine}
            </AppText>
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  text: {
    flex: 1,
    gap: 4,
  },
  courseChip: {
    marginTop: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    marginTop: 2,
    maxWidth: '100%',
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
  },
});

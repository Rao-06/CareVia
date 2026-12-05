import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText, type IconName } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import type { MedicineCourse } from '../utils/course';

/** Small pill with where a medicine is in its course. Icon and words, never colour alone. */
export function CourseChip({ course }: { course: MedicineCourse }) {
  const { colors } = useAppTheme();
  const look: Record<MedicineCourse['phase'], { bg: string; fg: string; icon: IconName }> = {
    stopped: { bg: colors.surfaceMuted, fg: colors.textSecondary, icon: 'pause-circle-outline' },
    upcoming: { bg: colors.infoSoft, fg: colors.info, icon: 'calendar-outline' },
    in_progress: { bg: colors.successSoft, fg: colors.success, icon: 'hourglass-outline' },
    ongoing: { bg: colors.successSoft, fg: colors.success, icon: 'infinite-outline' },
    ended: { bg: colors.warningSoft, fg: colors.warning, icon: 'flag-outline' },
  };
  const s = look[course.phase];
  return (
    <View style={[styles.chip, { backgroundColor: s.bg }]}>
      <Ionicons name={s.icon} size={14} color={s.fg} />
      <AppText variant="label" numberOfLines={1} style={[styles.text, { color: s.fg }]}>
        {course.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    maxWidth: '100%',
  },
  text: {
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
  },
});

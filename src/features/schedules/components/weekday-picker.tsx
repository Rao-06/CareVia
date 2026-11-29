import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { WEEKDAY_LONG, WEEKDAY_ORDER, WEEKDAY_SHORT } from '../constants';
import type { Weekday } from '../types';

export interface WeekdayPickerProps {
  value: Weekday[];
  onChange: (days: Weekday[]) => void;
  error?: string | null;
}

/** Multi-select row of days (Mon–Sun). Selected days are filled and announced as checked. */
export function WeekdayPicker({ value, onChange, error }: WeekdayPickerProps) {
  const { colors } = useAppTheme();

  const toggle = (day: Weekday) =>
    onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort());

  return (
    <View style={styles.container}>
      <AppText variant="label">Which days?</AppText>
      <View style={styles.row}>
        {WEEKDAY_ORDER.map((day) => {
          const selected = value.includes(day);
          return (
            <Pressable
              key={day}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={WEEKDAY_LONG[day]}
              onPress={() => toggle(day)}
              style={[
                styles.day,
                {
                  backgroundColor: selected ? colors.primary : colors.glassSurfaceStrong,
                  borderColor: selected ? colors.primary : error ? colors.danger : colors.border,
                },
              ]}>
              <AppText variant="label" style={{ color: selected ? colors.onPrimary : colors.text }}>
                {WEEKDAY_SHORT[day]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  day: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET - 8,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

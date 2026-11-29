import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { fontFamily, MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { MAX_INTERVAL_DAYS, MIN_INTERVAL_DAYS } from '../constants';

export interface IntervalStepperProps {
  value: number;
  onChange: (days: number) => void;
}

/** "Every [ − 3 + ] days" with large buttons instead of typing. */
export function IntervalStepper({ value, onChange }: IntervalStepperProps) {
  const { colors } = useAppTheme();

  const button = (icon: 'remove' | 'add', label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={[styles.button, { backgroundColor: disabled ? colors.disabled : colors.primary }]}>
      <Ionicons name={icon} size={ICON_SIZE.md} color={disabled ? colors.onDisabled : colors.onPrimary} />
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <AppText variant="label">How often?</AppText>
      <View
        style={styles.row}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Every ${value} days`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment' && value < MAX_INTERVAL_DAYS) onChange(value + 1);
          if (e.nativeEvent.actionName === 'decrement' && value > MIN_INTERVAL_DAYS) onChange(value - 1);
        }}>
        <AppText>Every</AppText>
        {button('remove', 'Fewer days', value - 1, value <= MIN_INTERVAL_DAYS)}
        <AppText style={[styles.value, { color: colors.primaryDeep }]}>{value}</AppText>
        {button('add', 'More days', value + 1, value >= MAX_INTERVAL_DAYS)}
        <AppText>days</AppText>
      </View>
      <AppText variant="caption" color="textSecondary">
        Counted from the start date.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  button: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontFamily: fontFamily.bold,
    fontSize: 24,
    lineHeight: 30,
    minWidth: 36,
    textAlign: 'center',
  },
});

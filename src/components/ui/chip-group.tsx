import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE } from './icon';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

export interface ChipGroupProps<T extends string> {
  label: string;
  options: readonly ChipOption<T>[];
  value: T | null;
  /** Called with the new value, or null when the selected chip is tapped again. */
  onChange: (value: T | null) => void;
  hint?: string;
  /** Validation message shown under the chips. */
  error?: string | null;
}

/**
 * Single-choice group of large chips. Tapping the selected chip clears it,
 * which suits optional answers. Selection is shown with a tick, not colour alone.
 */
export function ChipGroup<T extends string>({ label, options, value, onChange, hint, error }: ChipGroupProps<T>) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.container} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="label">{label}</AppText>
      {hint ? (
        <AppText variant="caption" color="textSecondary">
          {hint}
        </AppText>
      ) : null}
      <View style={styles.chips}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={option.label}
              onPress={() => onChange(selected ? null : option.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? colors.primary : colors.glassSurfaceStrong,
                  borderColor: selected ? colors.primary : error ? colors.danger : colors.border,
                },
              ]}>
              {selected ? <Ionicons name="checkmark" size={ICON_SIZE.sm} color={colors.onPrimary} /> : null}
              <AppText variant="label" style={{ color: selected ? colors.onPrimary : colors.text }}>
                {option.label}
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});

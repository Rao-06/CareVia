import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';

import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE } from './icon';

export interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | null;
}

/** Large tappable checkbox with a text label. The whole row is the touch target. */
export function Checkbox({ label, checked, onChange, error }: CheckboxProps) {
  const { colors } = useAppTheme();

  return (
    <>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        onPress={() => onChange(!checked)}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed ? colors.primarySoft : colors.glassSurfaceStrong,
            borderColor: error ? colors.danger : checked ? colors.primary : colors.border,
          },
        ]}>
        <Ionicons
          name={checked ? 'checkbox' : 'square-outline'}
          size={ICON_SIZE.lg}
          color={checked ? colors.primary : colors.textSecondary}
        />
        <AppText style={styles.label}>{label}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  label: {
    flex: 1,
  },
});

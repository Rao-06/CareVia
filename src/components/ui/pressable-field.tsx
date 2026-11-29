import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE, type IconName } from './icon';

export interface PressableFieldProps {
  label: string;
  /** Displayed value; when empty the placeholder is shown. */
  value: string | null;
  placeholder: string;
  onPress: () => void;
  icon?: IconName;
  hint?: string;
  error?: string | null;
}

/**
 * Looks like a GlassInput but opens a picker (date, list) instead of the keyboard.
 * Use it for values that should be chosen rather than typed.
 */
export function PressableField({ label, value, placeholder, onPress, icon, hint, error }: PressableFieldProps) {
  const { colors } = useAppTheme();
  const message = error ?? hint;

  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? 'not set'}`}
        accessibilityHint={error ?? hint ?? 'Opens a picker'}
        onPress={onPress}
        style={({ pressed }) => [
          styles.field,
          {
            backgroundColor: pressed ? colors.primarySoft : colors.glassSurfaceStrong,
            borderColor: error ? colors.danger : colors.border,
            borderWidth: error ? 1.5 : 1,
          },
        ]}>
        {icon ? <Ionicons name={icon} size={ICON_SIZE.sm} color={colors.textPlaceholder} /> : null}
        <AppText style={styles.value} color={value ? 'text' : 'textPlaceholder'}>
          {value ?? placeholder}
        </AppText>
        <Ionicons name="chevron-down" size={ICON_SIZE.sm} color={colors.primary} />
      </Pressable>
      {message ? (
        <AppText
          variant="caption"
          color={error ? 'danger' : 'textSecondary'}
          accessibilityLiveRegion={error ? 'polite' : 'none'}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  field: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  value: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
});

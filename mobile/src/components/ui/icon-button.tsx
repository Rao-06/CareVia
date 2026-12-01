import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, shadows, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { type IconName } from './icon';

export interface IconButtonProps {
  icon: IconName;
  /** Spoken by screen readers. Required because the button has no visible text. */
  accessibilityLabel: string;
  onPress: () => void;
  /** Optional count shown as a small badge (e.g. unread notifications). */
  badgeCount?: number;
  disabled?: boolean;
  /** glass (default): white frosted circle. plain: icon only, for use inside cards. */
  variant?: 'glass' | 'plain';
}

const SIZE = 44;

/** Round icon button for header actions such as Back, Notifications or Refresh. 44dp, tap area 48dp. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  badgeCount,
  disabled = false,
  variant = 'glass',
}: IconButtonProps) {
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={2}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'glass' && {
          backgroundColor: pressed ? colors.primarySoft : colors.glassSurfaceStrong,
          borderColor: colors.glassBorder,
          borderWidth: 1,
          boxShadow: shadows.surface,
        },
        variant === 'plain' && pressed && { backgroundColor: colors.primarySoft },
        {
          opacity: disabled ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}>
      <Ionicons name={icon} size={22} color={colors.primary} />
      {badgeCount ? (
        <View style={[styles.badge, { backgroundColor: colors.danger, borderColor: colors.surface }]}>
          <AppText variant="label" style={[styles.badgeText, { color: colors.onPrimary }]}>
            {badgeCount > 9 ? '9+' : badgeCount}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
  },
});

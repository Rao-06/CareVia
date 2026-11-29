import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { ICON_SIZE, type IconName } from './icon';

export interface InfoRowProps {
  icon: IconName;
  label: string;
  /** Shown as "Not added" when empty. */
  value: string | null;
  /** Optional element after the value, e.g. a "Not verified" tag. */
  accessory?: ReactNode;
  /** Makes the row a button with a chevron. */
  onPress?: () => void;
}

/** Read-only label/value row (profile details, medicine details). Optional chevron when pressable. */
export function InfoRow({ icon, label, value, accessory, onPress }: InfoRowProps) {
  const { colors } = useAppTheme();
  const display = value && value.trim() ? value : 'Not added';

  const content = (
    <>
      <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={ICON_SIZE.sm} color={colors.primary} />
      </View>
      <View style={styles.text}>
        <AppText variant="caption" color="textSecondary">
          {label}
        </AppText>
        <AppText color={value && value.trim() ? 'text' : 'textSecondary'}>{display}</AppText>
        {accessory}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} /> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display}`}
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primarySoft }]}>
        {content}
      </Pressable>
    );
  }

  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${display}`}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
});

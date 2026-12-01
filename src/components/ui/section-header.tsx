import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';

export interface SectionHeaderProps {
  title: string;
  /** Short line under the title. */
  subtitle?: string;
  /** Text of the link on the right, e.g. "See all". Shown only with onAction. */
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Heading for a group of content, with an optional link on the right
 * ("See all"). Use it above cards and lists so sections read consistently.
 */
export function SectionHeader({ title, subtitle, actionLabel = 'See all', onAction }: SectionHeaderProps) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.row}>
      <View style={styles.titles}>
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {onAction ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${actionLabel}: ${title}`}
          onPress={onAction}
          hitSlop={12}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
          <AppText variant="label" style={{ color: colors.emerald }}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  action: {
    paddingVertical: spacing.xs,
  },
});

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';

import { AppText } from './app-text';

export interface GlassHeaderProps {
  title: string;
  subtitle?: string;
  /** Element on the left, e.g. a back button. */
  left?: ReactNode;
  /** Element(s) on the right, e.g. a settings or help button. */
  right?: ReactNode;
  /**
   * Large title for the main tab screens (Medicines, History, Profile), in the
   * style of Apple Health. Detail screens use the compact bar with a back button.
   */
  large?: boolean;
}

/**
 * Screen header. Sits directly on the shared background (no card around it),
 * so screens feel open and calm. Pass it to `Screen` through the `header`
 * prop so it stays fixed while content scrolls underneath.
 */
export function GlassHeader({ title, subtitle, left, right, large = false }: GlassHeaderProps) {
  if (large) {
    return (
      <View style={styles.large}>
        <View style={styles.titles}>
          <AppText variant="title" color="primaryDeep" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" color="textSecondary" numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {right ? <View style={styles.actions}>{right}</View> : null}
      </View>
    );
  }

  return (
    <View style={styles.bar}>
      {left}
      <View style={styles.titles}>
        <AppText variant="heading" numberOfLines={1} color="primaryDeep">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <View style={styles.actions}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  large: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});

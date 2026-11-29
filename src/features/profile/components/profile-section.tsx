import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassCard, ICON_SIZE, type IconName } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';

export interface ProfileSectionProps {
  icon: IconName;
  title: string;
  /** Short line under the title, e.g. "Required details are marked". */
  description?: string;
  children: ReactNode;
}

/** Titled glass card that groups related profile details. */
export function ProfileSection({ icon, title, description, children }: ProfileSectionProps) {
  const { colors } = useAppTheme();

  return (
    <GlassCard>
      <View style={styles.header}>
        <View style={styles.titles}>
          <View style={styles.titleRow}>
            <Ionicons name={icon} size={ICON_SIZE.md} color={colors.emerald} />
            <AppText variant="heading">{title}</AppText>
          </View>
          {description ? (
            <AppText variant="caption" color="textSecondary">
              {description}
            </AppText>
          ) : null}
        </View>
      </View>
      {children}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});

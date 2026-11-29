import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, useAppTheme } from '@/theme';

import { AppText } from './app-text';
import { GlassCard } from './glass-card';
import { type IconName } from './icon';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  message: string;
  /** Optional buttons under the message. */
  action?: ReactNode;
  tone?: 'neutral' | 'danger';
}

/** Friendly placeholder for empty, unavailable or failed sections, so no area is ever left blank. */
export function EmptyState({ icon, title, message, action, tone = 'neutral' }: EmptyStateProps) {
  const { colors } = useAppTheme();
  const fg = tone === 'danger' ? colors.danger : colors.primary;
  const bg = tone === 'danger' ? colors.dangerSoft : colors.primarySoft;

  return (
    <GlassCard style={styles.card}>
      <View style={[styles.iconCircle, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={28} color={fg} />
      </View>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText color="textSecondary" align="center">
        {message}
      </AppText>
      {action ? <View style={styles.action}>{action}</View> : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});

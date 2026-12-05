import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import type { PlanCode } from '../types';

export interface PlanBadgeProps {
  code: PlanCode;
  /** The plan's display name; defaults to Basic / Premium. */
  name?: string;
}

/**
 * Small pill naming a plan. Premium: deep green with a diamond; Basic: muted
 * with a leaf. Always a word as well as a colour.
 */
export function PlanBadge({ code, name }: PlanBadgeProps) {
  const { colors } = useAppTheme();
  const premium = code === 'premium';
  const label = name ?? (premium ? 'Premium' : 'Basic');
  return (
    <View
      accessible
      accessibilityLabel={`Plan: ${label}`}
      style={[styles.badge, { backgroundColor: premium ? colors.primaryDeep : colors.surfaceMuted }]}>
      <Ionicons name={premium ? 'diamond' : 'leaf-outline'} size={13} color={premium ? colors.onPrimary : colors.emerald} />
      <AppText variant="label" style={[styles.text, { color: premium ? colors.onPrimary : colors.textSecondary }]}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  text: {
    fontSize: 13,
    lineHeight: 18,
  },
});

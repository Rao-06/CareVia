import Ionicons from '@expo/vector-icons/Ionicons';
import type { Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassCard, SectionHeader, type IconName } from '@/components/ui';
import { FEATURES, type FeatureKey } from '@/config/features';
import { radius, spacing, useAppTheme } from '@/theme';

export interface QuickAction {
  key: FeatureKey;
  label: string;
  icon: IconName;
  /** Where the action leads, or 'scan' for the prescription scanner sheet. */
  href: Href | 'scan' | null;
}

export const QUICK_ACTIONS: QuickAction[] = [
  {
    key: 'medicines',
    label: 'Add medicine',
    icon: 'add-circle-outline',
    href: '/medicine/new',
  },
  { key: 'prescriptions', label: 'Scan', icon: 'scan-outline', href: 'scan' },
  { key: 'history', label: 'History', icon: 'time-outline', href: '/history' },
  {
    key: 'caregivers',
    label: 'Caregivers',
    icon: 'people-outline',
    href: '/caregivers',
  },
];

export interface QuickActionsProps {
  /** Called with the action; the screen decides whether to navigate, open the scanner, or explain it is not ready. */
  onSelect: (action: QuickAction) => void;
}

/** Four compact shortcuts in one row. Actions for unbuilt modules are marked "Soon". */
export function QuickActions({ onSelect }: QuickActionsProps) {
  const { colors } = useAppTheme();

  return (
    <GlassCard>
      <SectionHeader title="Quick actions" />
      <View style={styles.grid}>
        {QUICK_ACTIONS.map((action) => {
          const available = FEATURES[action.key] && action.href !== null;
          return (
            <Pressable
              key={action.key}
              accessibilityRole="button"
              accessibilityLabel={available ? action.label : `${action.label}, coming soon`}
              onPress={() => onSelect(action)}
              style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.primarySoft }]}>
              <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name={action.icon} size={24} color={colors.primary} />
              </View>
              <AppText variant="label" align="center" numberOfLines={2}>
                {action.label}
              </AppText>
              {!available ? (
                <AppText variant="caption" color="textSecondary">
                  Soon
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tile: {
    flexGrow: 1,
    flexBasis: 68,
    minHeight: 88,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: spacing.sm,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

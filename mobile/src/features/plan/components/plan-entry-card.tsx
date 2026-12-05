import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import { usePlan } from '../context/plan-provider';
import { describePlan } from '../utils/describe-plan';
import { PlanBadge } from './plan-badge';

/**
 * The account's plan on the Profile tab: one tappable card that opens the
 * Plans screen, where the plans are compared and Premium can be paid for.
 */
export function PlanEntryCard() {
  const { colors } = useAppTheme();
  const { state, plan, isPremium } = usePlan();

  const line =
    plan !== null ? describePlan(plan) : state.status === 'error' ? 'Your plan could not be loaded' : 'Loading your plan…';
  const hint = isPremium ? 'See your plan and renew' : 'Compare plans and get Premium';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Your plan: ${line}. ${hint}`}
      onPress={() => router.push('/plans')}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: isPremium ? colors.primaryDeep : colors.glassSurfaceStrong,
          borderColor: isPremium ? colors.primaryDeep : colors.primary,
          opacity: pressed ? 0.85 : 1,
        },
      ]}>
      <View style={[styles.icon, { backgroundColor: isPremium ? colors.primary : colors.primarySoft }]}>
        <Ionicons name={isPremium ? 'diamond' : 'diamond-outline'} size={22} color={isPremium ? colors.onPrimary : colors.primary} />
      </View>
      <View style={styles.text}>
        <AppText variant="label" color={isPremium ? 'onPrimary' : 'textSecondary'}>
          YOUR PLAN
        </AppText>
        <View style={styles.row}>
          {plan ? <PlanBadge code={plan.code} name={plan.name} /> : null}
        </View>
        <AppText variant="bodyStrong" color={isPremium ? 'onPrimary' : 'text'} numberOfLines={2}>
          {line}
        </AppText>
        <AppText variant="caption" color={isPremium ? 'onPrimary' : 'primary'}>
          {hint}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.md} color={isPremium ? colors.onPrimary : colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1.5,
  },
  icon: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4 },
  row: { flexDirection: 'row' },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, GlassHeader, ICON_SIZE, IconButton, LoadingState, NoticeBanner, Screen } from '@/components/ui';
import { SwitchRow } from '@/components/ui/switch-row';
import { radius, spacing, useAppTheme } from '@/theme';

import { PaymentStatusCard } from '../components/payment-status-card';
import { PlanBadge } from '../components/plan-badge';
import { usePlan } from '../context/plan-provider';
import { usePaymentInfo } from '../hooks/use-payment-info';
import { planTier, type PlanSummary } from '../types';
import { describePlan, formatPlanPrice } from '../utils/describe-plan';

/**
 * Plans: the account's plan, Basic and each Premium offer with what they
 * include and cost, and "Get …" (or "Renew") on each offer, which opens the
 * payment screen for it.
 * Names, prices and benefits come from the admin dashboard's Plans page.
 */
export function PlansScreen() {
  const { colors } = useAppTheme();
  const { state, plans, isPremium, reload, setDemoPlan } = usePlan();
  const payment = usePaymentInfo();
  const [switching, setSwitching] = useState(false);

  const header = (
    <GlassHeader
      title="Plans"
      subtitle="Choose what suits you"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading plans…" />
      </Screen>
    );
  }
  if (state.status === 'error') {
    return (
      <Screen header={header}>
        <NoticeBanner tone="danger" title="Plans could not be loaded" message={state.message} />
        <GlassButton title="Try again" onPress={reload} />
      </Screen>
    );
  }

  const latest = payment.state.status === 'ready' ? payment.state.info.latestRequest : null;
  const pending = latest?.status === 'pending';
  // Premium offers first (in the order Carevia set): they are the ones with an action.
  const ordered = [...plans.filter((p) => planTier(p) === 'premium'), ...plans.filter((p) => planTier(p) === 'basic')];
  const recommended = ordered[0]?.code;

  return (
    <Screen header={header}>
      <GlassCard style={styles.current}>
        <AppText variant="label" color="textSecondary">
          YOUR PLAN
        </AppText>
        <View style={styles.row}>
          <PlanBadge code={state.plan.code} name={state.plan.name} />
          <AppText variant="bodyStrong" style={styles.flex}>
            {describePlan(state.plan)}
          </AppText>
        </View>
      </GlassCard>

      {latest && !(latest.status === 'approved' && !isPremium) ? <PaymentStatusCard request={latest} /> : null}

      {ordered.map((plan) => (
        <PlanCard
          key={plan.code}
          plan={plan}
          // Which Premium offer someone is on isn't known here, so only Basic is marked "current".
          current={planTier(plan) === 'basic' && state.plan.code === 'basic'}
          recommended={plan.code === recommended && ordered.length > 2}
          action={
            planTier(plan) !== 'premium' ? null : pending ? (
              <GlassButton title="Payment being checked" variant="secondary" disabled />
            ) : (
              <GlassButton
                title={isPremium ? `Renew with ${plan.name}` : `Get ${plan.name}`}
                icon={<Ionicons name="diamond-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={() => router.push({ pathname: '/plans/pay', params: { plan: plan.code } })}
              />
            )
          }
        />
      ))}

      <View style={styles.trust}>
        <Ionicons name="shield-checkmark-outline" size={ICON_SIZE.md} color={colors.emerald} />
        <AppText variant="caption" color="textSecondary" style={styles.flex}>
          You pay from your own bank or Easypaisa app. Carevia checks every payment by hand before switching Premium on, and the app
          never takes money from your account.
        </AppText>
      </View>

      {setDemoPlan ? (
        <SwitchRow
          label="Demo: use Premium"
          description="Development preview only. No payment is taken. With a real Carevia server, only an administrator can change your plan."
          value={isPremium}
          disabled={switching}
          onChange={(on) => {
            setSwitching(true);
            setDemoPlan(on ? 'premium' : 'basic')
              .catch(() => undefined)
              .finally(() => setSwitching(false));
          }}
        />
      ) : null}
    </Screen>
  );
}

function PlanCard({
  plan,
  current,
  recommended,
  action,
}: {
  plan: PlanSummary;
  current: boolean;
  recommended: boolean;
  action: ReactNode;
}) {
  const { colors } = useAppTheme();
  const premium = planTier(plan) === 'premium';
  return (
    <View
      style={[
        styles.plan,
        {
          backgroundColor: colors.glassSurfaceStrong,
          borderColor: premium ? colors.primary : colors.border,
          borderWidth: premium ? 2 : 1,
        },
      ]}>
      {recommended ? (
        <View style={[styles.ribbon, { backgroundColor: colors.primaryDeep }]}>
          <Ionicons name="star" size={12} color={colors.onPrimary} />
          <AppText variant="label" color="onPrimary">
            RECOMMENDED
          </AppText>
        </View>
      ) : null}
      <View style={styles.row}>
        <PlanBadge code={planTier(plan)} name={plan.name} />
        {current ? (
          <View style={[styles.currentTag, { backgroundColor: colors.successSoft }]}>
            <AppText variant="label" color="success">
              Current plan
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="heading" color="primaryDeep">
        {plan.price ? formatPlanPrice(plan.price) : premium ? 'Price coming soon' : 'Free'}
      </AppText>
      {plan.description ? <AppText color="textSecondary">{plan.description}</AppText> : null}
      <View style={styles.features}>
        {plan.features.map((f) => (
          <View key={f.key} style={styles.feature}>
            <Ionicons name="checkmark-circle" size={20} color={colors.emerald} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{f.label}</AppText>
              <AppText variant="caption" color="textSecondary">
                {f.description}
              </AppText>
            </View>
          </View>
        ))}
        {(plan.benefits ?? []).map((b) => (
          <View key={b} style={styles.feature}>
            <Ionicons name="sparkles" size={20} color={colors.emerald} />
            <AppText variant="bodyStrong" style={styles.flex}>
              {b}
            </AppText>
          </View>
        ))}
        {premium ? (
          <AppText variant="caption" color="textSecondary">
            Plus everything in Basic.
          </AppText>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  current: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  plan: {
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
    overflow: 'hidden',
  },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  currentTag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  features: { gap: spacing.md },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  trust: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingHorizontal: spacing.xs },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, type IconName } from '@/components/ui';
import { SwitchRow } from '@/components/ui/switch-row';
import { spacing, useAppTheme } from '@/theme';

import { usePlan } from '../context/plan-provider';
import type { PlanSummary } from '../types';
import { describePlan, formatPlanPrice } from '../utils/describe-plan';

import { PlanBadge } from './plan-badge';

/** How Premium is switched on: the patient pays outside the app, and Carevia checks the payment. */
export const UPGRADE_NOTE =
  'Pay by Meezan Bank transfer or Easypaisa, then send the transaction ID from the Plans screen. Premium starts once Carevia has checked your payment. The app never takes money from your account.';

function Line({ icon, text, detail, muted = false }: { icon: IconName; text: string; detail?: string; muted?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={18} color={muted ? colors.textPlaceholder : colors.emerald} style={styles.lineIcon} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" color={muted ? 'textSecondary' : 'text'}>
          {text}
        </AppText>
        {detail ? (
          <AppText variant="caption" color="textSecondary">
            {detail}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

function FeatureList({ plan, icon, muted }: { plan: PlanSummary; icon: IconName; muted?: boolean }) {
  return (
    <>
      {plan.features.map((f) => (
        <Line key={f.key} icon={icon} text={f.label} detail={f.description} muted={muted} />
      ))}
      {(plan.benefits ?? []).map((b) => (
        <Line key={`benefit-${b}`} icon="sparkles-outline" text={b} muted={muted} />
      ))}
    </>
  );
}

/**
 * The account's plan: name and dates, what it includes, and (on Basic) what
 * Premium adds and how to get it. Names, prices and benefits come from the
 * admin dashboard's Plans page. In the development preview it also shows the
 * labelled demo switch.
 */
export function PlanDetails() {
  const { state, plans, isPremium, reload, setDemoPlan } = usePlan();
  const [switching, setSwitching] = useState(false);

  if (state.status === 'loading') {
    return <AppText color="textSecondary">Loading your plan…</AppText>;
  }
  if (state.status === 'error') {
    return (
      <View style={styles.block}>
        <AppText color="textSecondary">{state.message} You can still use everything on your plan.</AppText>
        <GlassButton size="sm" variant="outline" align="start" title="Try again" onPress={reload} />
      </View>
    );
  }

  const basic = plans.find((p) => p.code === 'basic');
  const premium = plans.find((p) => p.code === 'premium');

  return (
    <View style={styles.block}>
      <View style={styles.current}>
        <PlanBadge code={state.plan.code} name={state.plan.name} />
        <AppText variant="bodyStrong" style={styles.flex}>
          {describePlan(state.plan)}
        </AppText>
      </View>
      {isPremium ? (
        <AppText variant="caption" color="textSecondary">
          Premium is not renewed automatically. Carevia adds more time when a payment has been checked.
        </AppText>
      ) : null}

      <AppText variant="label" color="textSecondary">
        INCLUDED IN YOUR PLAN
      </AppText>
      {basic ? <FeatureList plan={basic} icon="checkmark-circle" /> : null}
      {isPremium && premium ? <FeatureList plan={premium} icon="checkmark-circle" /> : null}

      {!isPremium && premium ? (
        <View style={styles.block}>
          <View style={styles.current}>
            <PlanBadge code="premium" name={premium.name} />
            <AppText variant="label" color="textSecondary">
              ADDS
            </AppText>
          </View>
          <FeatureList plan={premium} icon="lock-closed-outline" muted />
          <AppText variant="bodyStrong" color="primaryDeep">
            {premium.price ? formatPlanPrice(premium.price) : 'Price not announced yet'}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {UPGRADE_NOTE}
          </AppText>
        </View>
      ) : null}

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
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
  current: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  lineIcon: {
    marginTop: 3,
  },
  flex: {
    flex: 1,
  },
});

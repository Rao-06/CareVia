import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, ICON_SIZE } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import { usePlan } from '../context/plan-provider';
import { formatPlanPrice } from '../utils/describe-plan';

import { UPGRADE_NOTE } from './plan-details';
import { UpgradeSheet } from './upgrade-sheet';
import { mainPremium } from '../types';

export interface PremiumRequiredNoticeProps {
  /** What needs Premium, e.g. the server's message. */
  message: string;
}

/**
 * Shown when a Premium-only action is not available on the account's plan
 * (the server refused it, or the plan is Basic). Says what Premium costs, if
 * set, and offers "Upgrade", which opens the upgrade sheet (plans and how to
 * pay). The patient can close it and carry on with their plan.
 */
export function PremiumRequiredNotice({ message }: PremiumRequiredNoticeProps) {
  const { colors } = useAppTheme();
  const { plans } = usePlan();
  const premium = mainPremium(plans);
  const name = premium?.name ?? 'Premium';
  const [sheet, setSheet] = useState(false);

  return (
    <>
      <View
        accessibilityRole="alert"
        style={[styles.box, { backgroundColor: colors.primarySoft, borderColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: colors.primaryDeep }]}>
          <Ionicons name="diamond" size={16} color={colors.onPrimary} />
        </View>
        <View style={styles.text}>
          <AppText variant="bodyStrong" color="primaryDeep">
            {name} feature
          </AppText>
          <AppText variant="caption">{message}</AppText>
          {premium?.price ? (
            <AppText variant="caption" color="primaryDeep">
              {name}: {formatPlanPrice(premium.price)}
            </AppText>
          ) : null}
          <AppText variant="caption" color="textSecondary">
            {UPGRADE_NOTE}
          </AppText>
          <GlassButton
            size="sm"
            align="start"
            title={`Upgrade to ${name}`}
            icon={<Ionicons name="diamond-outline" size={ICON_SIZE.sm} color={colors.onPrimary} />}
            onPress={() => setSheet(true)}
          />
        </View>
      </View>
      <UpgradeSheet visible={sheet} onClose={() => setSheet(false)} message={message} />
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
});

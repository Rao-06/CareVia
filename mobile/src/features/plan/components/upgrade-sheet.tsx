import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText, BottomSheet, GlassButton, ICON_SIZE } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import { usePlan } from '../context/plan-provider';
import { formatPlanPrice } from '../utils/describe-plan';
import { mainPremium } from '../types';

export interface UpgradeSheetProps {
  visible: boolean;
  onClose: () => void;
  /** What the patient tried to use, e.g. "Reading medicines from a photo is a Premium feature." */
  message?: string;
}

/**
 * "Upgrade your plan": shown when a Basic account taps a Premium feature.
 * Lists what Premium adds and its price, then either opens the plans and
 * payment screens or closes ("Not now"). Nothing is charged here.
 */
export function UpgradeSheet({ visible, onClose, message }: UpgradeSheetProps) {
  const { colors } = useAppTheme();
  const { plans } = usePlan();
  const premium = mainPremium(plans);
  const name = premium?.name ?? 'Premium';
  const { height } = useWindowDimensions();

  return (
    <BottomSheet visible={visible} title={`Upgrade to ${name}`} subtitle="Unlock the features below" onClose={onClose}>
      <ScrollView style={{ maxHeight: height * 0.75 }} contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: colors.primaryDeep }]}>
          <View style={[styles.heroIcon, { backgroundColor: colors.emerald }]}>
            <Ionicons name="diamond" size={22} color={colors.onPrimary} />
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyStrong" color="onPrimary">
              {name}
            </AppText>
            <AppText variant="caption" color="onPrimary">
              {premium?.price ? formatPlanPrice(premium.price) : 'Price coming soon'}
            </AppText>
          </View>
        </View>

        {message ? (
          <AppText color="textSecondary" style={styles.message}>
            {message}
          </AppText>
        ) : null}

        <View style={styles.list}>
          {(premium?.features ?? []).map((f) => (
            <View key={f.key} style={styles.row}>
              <Ionicons name="checkmark-circle" size={20} color={colors.emerald} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{f.label}</AppText>
                <AppText variant="caption" color="textSecondary">
                  {f.description}
                </AppText>
              </View>
            </View>
          ))}
          {(premium?.benefits ?? []).map((b) => (
            <View key={b} style={styles.row}>
              <Ionicons name="sparkles" size={20} color={colors.emerald} />
              <AppText variant="bodyStrong" style={styles.flex}>
                {b}
              </AppText>
            </View>
          ))}
        </View>

        <View style={[styles.methods, { borderColor: colors.border }]}>
          <AppText variant="label" color="textSecondary">
            HOW TO PAY
          </AppText>
          <View style={styles.row}>
            <Ionicons name="business-outline" size={20} color={colors.primary} />
            <AppText variant="bodyStrong" style={styles.flex}>
              Meezan Bank transfer
            </AppText>
          </View>
          <View style={styles.row}>
            <Ionicons name="phone-portrait-outline" size={20} color={colors.primary} />
            <AppText variant="bodyStrong" style={styles.flex}>
              Easypaisa
            </AppText>
          </View>
        </View>

        <GlassButton
          title={`Pay for ${name}`}
          icon={<Ionicons name="arrow-forward" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={() => {
            onClose();
            router.push('/plans/pay');
          }}
        />
        <GlassButton
          title="Compare plans"
          variant="secondary"
          onPress={() => {
            onClose();
            router.push('/plans');
          }}
        />
        <GlassButton title="Not now" variant="ghost" onPress={onClose} />
        <AppText variant="caption" color="textSecondary" align="center">
          You send the money from your own app and add the transaction ID. Premium starts once Carevia has checked it.
        </AppText>
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: spacing.lg },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: { marginTop: spacing.xs },
  list: { gap: spacing.md, marginVertical: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  methods: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radius.lg },
});

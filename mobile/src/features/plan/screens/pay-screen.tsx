import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassInput,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { pickPrescriptionPhoto, type PhotoSource } from '@/features/prescriptions/services/pick-prescription-photo';
import { ApiError } from '@/services/api';
import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';

import { PaymentStatusCard } from '../components/payment-status-card';
import { usePlan } from '../context/plan-provider';
import { usePaymentInfo } from '../hooks/use-payment-info';
import { validatePaymentForm, type PaymentFormErrors } from '../logic/payment-form';
import { planService } from '../services';
import { mainPremium, planTier, type PaymentAccount, type PaymentMethod, type PaymentRequest } from '../types';
import { formatPlanPrice } from '../utils/describe-plan';

const ICONS: Record<PaymentMethod, React.ComponentProps<typeof Ionicons>['name']> = {
  bank_transfer: 'business-outline',
  easypaisa: 'phone-portrait-outline',
};

/**
 * Paying for Premium, in three steps: send the money to one of Carevia's
 * accounts (shown from the server), enter the transaction ID, and add a
 * screenshot of the receipt. Carevia checks it by hand; nothing is charged
 * by the app and the plan only changes once an administrator approves it.
 */
export function PayScreen() {
  const { colors } = useAppTheme();
  const userId = useAuth().session?.user.id ?? null;
  const { plans } = usePlan();
  // The offer chosen on the Plans screen (older links: the main Premium plan).
  const { plan: chosen } = useLocalSearchParams<{ plan?: string }>();
  const premium = plans.find((p) => p.code === chosen && planTier(p) === 'premium') ?? mainPremium(plans);
  const { state, reload } = usePaymentInfo();

  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [transactionId, setTransactionId] = useState('');
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [errors, setErrors] = useState<PaymentFormErrors>({});
  const [pickProblem, setPickProblem] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<PaymentRequest | null>(null);

  const header = (
    <GlassHeader
      title={`Pay for ${premium?.name ?? 'Premium'}`}
      subtitle="Bank transfer or Easypaisa"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading payment details…" />
      </Screen>
    );
  }
  if (state.status === 'error') {
    return (
      <Screen header={header}>
        <NoticeBanner tone="danger" title="Payment details could not be loaded" message={state.message} />
        <GlassButton title="Try again" onPress={reload} />
      </Screen>
    );
  }

  if (sent) {
    return (
      <Screen header={header}>
        <GlassCard style={styles.done}>
          <View style={[styles.doneIcon, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="checkmark-done" size={36} color={colors.success} />
          </View>
          <AppText variant="heading" color="primaryDeep" align="center">
            Payment details sent
          </AppText>
          <AppText align="center" color="textSecondary">
            Carevia will match transaction {sent.transactionId} with the account, usually within one working day. Premium switches on as
            soon as it is confirmed, and you can see the status on the Plans screen.
          </AppText>
        </GlassCard>
        <GlassButton title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  const { accounts, latestRequest } = state.info;
  // No price yet: there is nothing to pay (the server refuses payments too).
  if (plans.length > 0 && !premium?.price) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="pricetag-outline"
          title="Price coming soon"
          message={`${premium?.name ?? 'Premium'} can’t be bought yet because its price hasn’t been set. Please check again later.`}
          action={<GlassButton title="Back to plans" variant="secondary" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }
  if (latestRequest?.status === 'pending') {
    return (
      <Screen header={header}>
        <PaymentStatusCard request={latestRequest} />
        <GlassButton title="Back to plans" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const pick = async (source: PhotoSource) => {
    setPickProblem(null);
    const result = await pickPrescriptionPhoto(source);
    if (result.status === 'picked') {
      setScreenshotUri(result.uri);
      setErrors((e) => ({ ...e, screenshot: undefined }));
    } else if (result.status !== 'cancelled') {
      setPickProblem(result.message);
    }
  };

  const submit = async () => {
    const problems = validatePaymentForm({ method, transactionId, screenshotUri });
    setErrors(problems);
    setSendError(null);
    if (Object.keys(problems).length || !method || !screenshotUri || !userId) return;
    setSending(true);
    try {
      setSent(await planService.submitPayment(userId, { method, transactionId, screenshotUri, planCode: premium?.code }));
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Your payment details could not be sent. Please try again.');
      if (error instanceof ApiError && error.status === 409) reload();
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen header={header}>
      {latestRequest?.status === 'rejected' ? <PaymentStatusCard request={latestRequest} /> : null}

      <View style={[styles.amount, { backgroundColor: colors.primaryDeep }]}>
        <AppText variant="label" color="onPrimary">
          AMOUNT TO PAY
        </AppText>
        <AppText variant="title" color="onPrimary">
          {premium?.price ? formatPlanPrice(premium.price) : 'Price coming soon'}
        </AppText>
        <AppText variant="caption" color="onPrimary">
          {premium?.name ?? 'Premium'} plan
        </AppText>
      </View>

      <GlassCard style={styles.step}>
        <Step number={1} title="Send the money to one of these accounts" />
        <View accessibilityRole="radiogroup" style={styles.accounts}>
          {accounts.map((account) => (
            <AccountOption
              key={account.method}
              account={account}
              selected={method === account.method}
              onSelect={() => {
                setMethod(account.method);
                setErrors((e) => ({ ...e, method: undefined }));
              }}
            />
          ))}
        </View>
        {errors.method ? (
          <AppText variant="caption" color="danger">
            {errors.method}
          </AppText>
        ) : (
          <AppText variant="caption" color="textSecondary">
            Press and hold an account number to copy it.
          </AppText>
        )}
      </GlassCard>

      <GlassCard style={styles.step}>
        <Step number={2} title="Enter the transaction ID" />
        <GlassInput
          label="Transaction ID"
          value={transactionId}
          onChangeText={(v) => {
            setTransactionId(v);
            setErrors((e) => ({ ...e, transactionId: undefined }));
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={80}
          placeholder="e.g. 0123456789"
          hint="Shown on your receipt or in the confirmation SMS."
          error={errors.transactionId}
        />
      </GlassCard>

      <GlassCard style={styles.step}>
        <Step number={3} title="Add a screenshot of the receipt" />
        {screenshotUri ? (
          <View style={styles.previewWrap}>
            <Image
              source={{ uri: screenshotUri }}
              style={[styles.preview, { backgroundColor: colors.surfaceMuted }]}
              contentFit="contain"
              accessibilityLabel="Your payment receipt"
            />
            <View style={styles.previewActions}>
              <GlassButton size="sm" variant="outline" title="Change" onPress={() => pick('library')} flex />
              <GlassButton size="sm" variant="dangerGhost" title="Remove" onPress={() => setScreenshotUri(null)} flex />
            </View>
          </View>
        ) : (
          <View style={styles.previewActions}>
            <GlassButton
              variant="secondary"
              title="Choose screenshot"
              icon={<Ionicons name="images-outline" size={ICON_SIZE.md} color={colors.primary} />}
              onPress={() => pick('library')}
              flex
            />
            <GlassButton
              variant="outline"
              title="Take photo"
              icon={<Ionicons name="camera-outline" size={ICON_SIZE.md} color={colors.primary} />}
              onPress={() => pick('camera')}
              flex
            />
          </View>
        )}
        {errors.screenshot ? (
          <AppText variant="caption" color="danger">
            {errors.screenshot}
          </AppText>
        ) : null}
        {pickProblem ? <NoticeBanner tone="warning" message={pickProblem} /> : null}
      </GlassCard>

      {sendError ? <NoticeBanner tone="danger" message={sendError} /> : null}
      <GlassButton
        title="Send for checking"
        loading={sending}
        icon={<Ionicons name="paper-plane-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={submit}
      />
      <AppText variant="caption" color="textSecondary" align="center">
        Carevia checks your payment by hand before switching Premium on. Nothing is charged by the app.
      </AppText>
    </Screen>
  );
}

function Step({ number, title }: { number: number; title: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.stepTitle}>
      <View style={[styles.stepNumber, { backgroundColor: colors.primary }]}>
        <AppText variant="label" color="onPrimary">
          {number}
        </AppText>
      </View>
      <AppText variant="bodyStrong" style={styles.flex}>
        {title}
      </AppText>
    </View>
  );
}

function AccountOption({ account, selected, onSelect }: { account: PaymentAccount; selected: boolean; onSelect: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${account.provider}. Account title ${account.accountTitle}. Account number ${account.accountNumber}`}
      onPress={onSelect}
      style={[
        styles.account,
        { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.glassSurfaceStrong },
      ]}>
      <View style={styles.accountHead}>
        <View style={[styles.accountIcon, { backgroundColor: selected ? colors.primary : colors.surfaceMuted }]}>
          <Ionicons name={ICONS[account.method]} size={20} color={selected ? colors.onPrimary : colors.primary} />
        </View>
        <AppText variant="bodyStrong" style={styles.flex}>
          {account.provider}
        </AppText>
        <Ionicons
          name={selected ? 'radio-button-on' : 'radio-button-off'}
          size={ICON_SIZE.md}
          color={selected ? colors.primary : colors.textSecondary}
        />
      </View>
      <AppText variant="caption" color="textSecondary">
        Account title
      </AppText>
      <AppText selectable variant="bodyStrong">
        {account.accountTitle}
      </AppText>
      <AppText variant="caption" color="textSecondary">
        {account.method === 'easypaisa' ? 'Easypaisa number' : 'Account number'}
      </AppText>
      <AppText selectable variant="heading" color="primaryDeep" style={styles.number}>
        {account.accountNumber}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  amount: { borderRadius: radius.xl, padding: spacing.xl, gap: spacing.xs },
  step: { gap: spacing.md },
  stepTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepNumber: { width: 26, height: 26, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  accounts: { gap: spacing.sm },
  account: { minHeight: MIN_TOUCH_TARGET, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: 2 },
  accountHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  accountIcon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  number: { letterSpacing: 1 },
  previewWrap: { gap: spacing.sm },
  preview: { width: '100%', height: 260, borderRadius: radius.md },
  previewActions: { flexDirection: 'row', gap: spacing.sm },
  done: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  doneIcon: { width: 72, height: 72, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});

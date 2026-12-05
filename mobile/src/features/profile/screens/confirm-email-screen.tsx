import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, GlassHeader, GlassInput, IconButton, ICON_SIZE, NoticeBanner, Screen } from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { spacing, useAppTheme } from '@/theme';

import { useProfile } from '../context/profile-provider';
import {
  confirmEmailVerificationCode,
  sendEmailVerificationCode,
  verificationErrorMessage,
} from '../services/email-verification';

/**
 * Profile → Verify email: Carevia emails a 6-digit code to the account's
 * address; entering it marks the address as verified.
 */
export function ConfirmEmailScreen() {
  const { colors } = useAppTheme();
  const { mode, session } = useAuth();
  const { reload } = useProfile();
  const email = session?.user.email ?? '';
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = () => {
    reload();
    setDone(true);
  };

  const onSend = async () => {
    setError(null);
    setBusy(true);
    try {
      if (await sendEmailVerificationCode()) finish();
      else {
        setSent(true);
        setCode('');
      }
    } catch (e) {
      setError(verificationErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Enter the 6-digit code from the email.');
      return;
    }
    setCodeError(undefined);
    setBusy(true);
    try {
      await confirmEmailVerificationCode(code);
      finish();
    } catch (e) {
      setError(verificationErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <GlassHeader
      title="Verify email"
      subtitle={email}
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (mode === 'development-preview') {
    return (
      <Screen header={header}>
        <NoticeBanner tone="info" message="This is a preview: email addresses can only be verified when Carevia’s server is connected." />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen header={header}>
        <GlassCard>
          <View style={styles.block}>
            <Ionicons name="checkmark-circle" size={ICON_SIZE.lg} color={colors.success} />
            <AppText variant="bodyStrong">Your email address is verified.</AppText>
            <GlassButton title="Back to profile" onPress={() => router.back()} />
          </View>
        </GlassCard>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <GlassCard>
        <View style={styles.block}>
          {sent ? (
            <>
              <AppText>
                We sent a 6-digit code to <AppText variant="bodyStrong">{email}</AppText>. It works once and expires in 15
                minutes. Please also check your spam folder.
              </AppText>
              <GlassInput
                label="Code from the email"
                placeholder="6-digit code"
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                error={codeError}
                leftIcon={<Ionicons name="keypad-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={onConfirm}
              />
              {error ? <NoticeBanner tone="danger" title="Not verified" message={error} /> : null}
              <GlassButton
                title="Verify"
                loading={busy}
                icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={onConfirm}
              />
              <GlassButton title="Send a new code" variant="outline" disabled={busy} onPress={onSend} />
            </>
          ) : (
            <>
              <AppText>
                Confirm that <AppText variant="bodyStrong">{email}</AppText> is your email address. Carevia will email you a
                6-digit code.
              </AppText>
              {error ? <NoticeBanner tone="danger" title="Code not sent" message={error} /> : null}
              <GlassButton
                title="Send code"
                loading={busy}
                icon={<Ionicons name="send-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={onSend}
              />
            </>
          )}
        </View>
      </GlassCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
});

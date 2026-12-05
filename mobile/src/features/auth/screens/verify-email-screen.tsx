import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AppText, GlassButton, GlassInput, ICON_SIZE, NoticeBanner } from '@/components/ui';
import { useAppTheme } from '@/theme';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { useAuth } from '../context/auth-provider';
import { toAuthErrorMessage } from '../utils/error-message';

/**
 * Confirms a new account's email address: Carevia's server emailed a 6-digit
 * code (valid 15 minutes) when the account was created, or when the patient
 * tried to sign in before confirming. The account opens once the code is entered.
 */
export function VerifyEmailScreen() {
  const { colors } = useAppTheme();
  const { verifyEmail, resendVerificationCode } = useAuth();
  const { email = '', sent } = useLocalSearchParams<{ email?: string; sent?: string }>();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const onVerify = async () => {
    setSubmitError(null);
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Enter the 6-digit code from the email.');
      return;
    }
    setCodeError(undefined);
    setSubmitting(true);
    try {
      await verifyEmail({ email, code });
      // Signed in: protected routes move the patient into the app.
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    setSubmitError(null);
    setSubmitting(true);
    try {
      await resendVerificationCode(email);
      setResent(true);
      setCode('');
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const backToSignIn = () => router.replace('/login');

  return (
    <AuthScreenLayout icon="mail-open-outline" title="Confirm your email" subtitle="Enter the code we emailed you.">
      <AppText>
        {sent ? 'Your email address is not confirmed yet. ' : ''}We sent a 6-digit code to{' '}
        <AppText variant="bodyStrong">{email}</AppText>. It works once and expires in 15 minutes. Please also check your
        spam folder.
      </AppText>
      {resent ? <NoticeBanner tone="success" message="A new code is on its way. Only the newest code works." /> : null}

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
        onSubmitEditing={onVerify}
      />

      {submitError ? <NoticeBanner tone="danger" title="Not confirmed" message={submitError} /> : null}

      <GlassButton
        title="Confirm and continue"
        loading={submitting}
        icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={onVerify}
      />
      <GlassButton title="Send a new code" variant="outline" disabled={submitting} onPress={onResend} />
      <GlassButton title="Back to sign in" variant="ghost" onPress={backToSignIn} />
    </AuthScreenLayout>
  );
}

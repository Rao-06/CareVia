import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';

import { AppText, GlassButton, GlassInput, ICON_SIZE, NoticeBanner } from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { useAppTheme } from '@/theme';
import { validateForgotPasswordForm, type ForgotPasswordFormValues } from '@/validation/auth';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { PreviewModeNotice } from '../components/preview-mode-notice';
import { useAuth } from '../context/auth-provider';
import { toAuthErrorMessage } from '../utils/error-message';

const INITIAL: ForgotPasswordFormValues = { email: '' };

export function ForgotPasswordScreen() {
  const { colors } = useAppTheme();
  const { requestPasswordReset } = useAuth();
  const form = useForm({
    initialValues: INITIAL,
    validate: validateForgotPasswordForm,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const onSubmit = async () => {
    setSubmitError(null);
    if (!form.validateAll()) return;
    setSubmitting(true);
    try {
      const email = form.values.email.trim();
      await requestPasswordReset(email);
      setSentTo(email);
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const backToSignIn = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  if (sentTo) {
    return (
      <AuthScreenLayout icon="mail-open-outline" title="Check your email" subtitle="Your request has been received.">
        {/* Same message whether or not the email is registered, so accounts cannot be discovered. */}
        <AppText>
          If an account exists for <AppText variant="bodyStrong">{sentTo}</AppText>, we will send instructions to reset
          your password. Please also check your spam folder.
        </AppText>
        <PreviewModeNotice message="This is a preview: no email is actually sent until Carevia's server is connected." />
        <GlassButton title="Back to sign in" onPress={backToSignIn} />
      </AuthScreenLayout>
    );
  }

  return (
    <AuthScreenLayout
      icon="key-outline"
      title="Forgot your password?"
      subtitle="Enter the email you signed up with and we will help you reset it.">
      <GlassInput
        label="Email address"
        placeholder="name@example.com"
        value={form.values.email}
        onChangeText={(v) => form.setValue('email', v)}
        onBlur={() => form.touch('email')}
        error={form.errors.email}
        leftIcon={<Ionicons name="mail-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={onSubmit}
      />

      {submitError ? <NoticeBanner tone="danger" title="Request not sent" message={submitError} /> : null}

      <GlassButton
        title="Send reset instructions"
        loading={submitting}
        icon={<Ionicons name="send-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={onSubmit}
      />
      <GlassButton title="Back to sign in" variant="ghost" onPress={backToSignIn} />
    </AuthScreenLayout>
  );
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassInput, ICON_SIZE, NoticeBanner, PasswordInput } from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { spacing, useAppTheme } from '@/theme';
import {
  validateForgotPasswordForm,
  validateResetPasswordForm,
  type ForgotPasswordFormValues,
  type ResetPasswordFormValues,
} from '@/validation/auth';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { PasswordRequirements } from '../components/password-requirements';
import { PreviewModeNotice } from '../components/preview-mode-notice';
import { useAuth } from '../context/auth-provider';
import { toAuthErrorMessage } from '../utils/error-message';

const INITIAL: ForgotPasswordFormValues = { email: '' };
const INITIAL_RESET: ResetPasswordFormValues = { code: '', password: '', confirmPassword: '' };

/**
 * Forgot password, in two steps:
 * 1. The patient's email: the server emails a 6-digit code (valid 15 minutes).
 * 2. The code and a new password. Every device is then signed out, and the
 *    patient signs in with the new password.
 */
export function ForgotPasswordScreen() {
  const { colors } = useAppTheme();
  const { mode, requestPasswordReset, confirmPasswordReset } = useAuth();
  const form = useForm({
    initialValues: INITIAL,
    validate: validateForgotPasswordForm,
  });
  const resetForm = useForm({
    initialValues: INITIAL_RESET,
    validate: validateResetPasswordForm,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [done, setDone] = useState(false);

  const sendCode = async (email: string) => {
    await requestPasswordReset(email);
    setSentTo(email);
  };

  const onSubmit = async () => {
    setSubmitError(null);
    if (!form.validateAll()) return;
    setSubmitting(true);
    try {
      await sendCode(form.values.email.trim());
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    if (!sentTo) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await sendCode(sentTo);
      setResent(true);
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const onReset = async () => {
    if (!sentTo) return;
    setSubmitError(null);
    if (!resetForm.validateAll()) return;
    setSubmitting(true);
    try {
      await confirmPasswordReset({ email: sentTo, code: resetForm.values.code.trim(), newPassword: resetForm.values.password });
      setDone(true);
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const backToSignIn = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  if (done) {
    return (
      <AuthScreenLayout icon="checkmark-circle-outline" title="Password changed" subtitle="You can sign in now.">
        <AppText>
          Your new password is saved. For your safety, Carevia signed out every device. Sign in with your new password.
        </AppText>
        <GlassButton title="Sign in" onPress={() => router.replace('/login')} />
      </AuthScreenLayout>
    );
  }

  if (sentTo && mode === 'development-preview') {
    return (
      <AuthScreenLayout icon="mail-open-outline" title="Check your email" subtitle="Your request has been received.">
        <AppText>
          If an account exists for <AppText variant="bodyStrong">{sentTo}</AppText>, we will send a code to reset your
          password. Please also check your spam folder.
        </AppText>
        <PreviewModeNotice message="This is a preview: no email is actually sent until Carevia's server is connected." />
        <GlassButton title="Back to sign in" onPress={backToSignIn} />
      </AuthScreenLayout>
    );
  }

  if (sentTo) {
    return (
      <AuthScreenLayout icon="mail-open-outline" title="Check your email" subtitle="Enter the code and a new password.">
        {/* Same message whether or not the email is registered, so accounts cannot be discovered. */}
        <AppText>
          If an account exists for <AppText variant="bodyStrong">{sentTo}</AppText>, we sent it a 6-digit code. It works
          once and expires in 15 minutes. Please also check your spam folder.
        </AppText>
        {resent ? <NoticeBanner tone="success" message="A new code is on its way. Only the newest code works." /> : null}

        <GlassInput
          label="Code from the email"
          placeholder="6-digit code"
          value={resetForm.values.code}
          onChangeText={(v) => resetForm.setValue('code', v.replace(/\D/g, '').slice(0, 6))}
          onBlur={() => resetForm.touch('code')}
          error={resetForm.errors.code}
          leftIcon={<Ionicons name="keypad-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          returnKeyType="next"
        />
        <View style={styles.passwordBlock}>
          <PasswordInput
            label="New password"
            placeholder="Create a new password"
            value={resetForm.values.password}
            onChangeText={(v) => resetForm.setValue('password', v)}
            onBlur={() => resetForm.touch('password')}
            error={resetForm.errors.password}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
          />
          <PasswordRequirements password={resetForm.values.password} />
        </View>
        <PasswordInput
          label="Confirm new password"
          placeholder="Type your new password again"
          value={resetForm.values.confirmPassword}
          onChangeText={(v) => resetForm.setValue('confirmPassword', v)}
          onBlur={() => resetForm.touch('confirmPassword')}
          error={resetForm.errors.confirmPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={onReset}
        />

        {submitError ? <NoticeBanner tone="danger" title="Password not changed" message={submitError} /> : null}

        <GlassButton
          title="Change password"
          loading={submitting}
          icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={onReset}
        />
        <GlassButton title="Send a new code" variant="outline" disabled={submitting} onPress={onResend} />
        <GlassButton title="Back to sign in" variant="ghost" onPress={backToSignIn} />
      </AuthScreenLayout>
    );
  }

  return (
    <AuthScreenLayout
      icon="key-outline"
      title="Forgot your password?"
      subtitle="Enter the email you signed up with and we will email you a code to reset it.">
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
        title="Send reset code"
        loading={submitting}
        icon={<Ionicons name="send-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={onSubmit}
      />
      <GlassButton title="Back to sign in" variant="ghost" onPress={backToSignIn} />
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  passwordBlock: {
    gap: spacing.sm,
  },
});

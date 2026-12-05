import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassInput, ICON_SIZE, NoticeBanner, PasswordInput } from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { spacing, useAppTheme } from '@/theme';
import { validateLoginForm, type LoginFormValues } from '@/validation/auth';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { PreviewModeNotice } from '../components/preview-mode-notice';
import { useAuth } from '../context/auth-provider';
import { AuthError } from '../types';
import { toAuthErrorMessage } from '../utils/error-message';

const INITIAL: LoginFormValues = { email: '', password: '' };

export function LoginScreen() {
  const { colors } = useAppTheme();
  const { signIn } = useAuth();
  const form = useForm({ initialValues: INITIAL, validate: validateLoginForm });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const onSubmit = async () => {
    setSubmitError(null);
    if (!form.validateAll()) return;
    setSubmitting(true);
    try {
      await signIn({
        email: form.values.email.trim(),
        password: form.values.password,
      });
      // Protected routes move the patient into the app once the session exists.
    } catch (error) {
      if (error instanceof AuthError && error.code === 'email_not_verified') {
        // The server emailed a new code: enter it to finish signing in.
        setSubmitting(false);
        router.push({ pathname: '/verify-email', params: { email: form.values.email.trim(), sent: '1' } });
        return;
      }
      setSubmitError(toAuthErrorMessage(error));
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenLayout
      icon="person-outline"
      title="Welcome back"
      subtitle="Sign in to see your medicines and reminders."
      footer={
        <>
          <AppText color="textSecondary">New to Carevia?</AppText>
          <GlassButton
            title="Create an account"
            variant="ghost"
            size="sm"
            onPress={() => router.replace('/register')}
          />
        </>
      }>
      <PreviewModeNotice message="Carevia's server is not connected yet. Signing in starts a preview on this device only. Your password is not checked or saved." />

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
        returnKeyType="next"
      />

      <View style={styles.passwordBlock}>
        <PasswordInput
          label="Password"
          placeholder="Enter your password"
          value={form.values.password}
          onChangeText={(v) => form.setValue('password', v)}
          onBlur={() => form.touch('password')}
          error={form.errors.password}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={onSubmit}
        />
        <View style={styles.forgot}>
          <GlassButton
            title="Forgot password?"
            variant="ghost"
            size="sm"
            align="end"
            onPress={() => router.push('/forgot-password')}
          />
        </View>
      </View>

      {submitError ? <NoticeBanner tone="danger" title="Could not sign in" message={submitError} /> : null}

      <GlassButton
        title="Sign in"
        loading={submitting}
        icon={<Ionicons name="log-in-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={onSubmit}
      />
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  passwordBlock: {
    gap: spacing.xs,
  },
  forgot: {
    marginRight: -spacing.md,
  },
});

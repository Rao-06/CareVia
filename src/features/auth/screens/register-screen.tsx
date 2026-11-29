import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassInput, ICON_SIZE, NoticeBanner, PasswordInput } from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { spacing, useAppTheme } from '@/theme';
import { validateRegisterForm, type RegisterFormValues } from '@/validation/auth';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { PasswordRequirements } from '../components/password-requirements';
import { PreviewModeNotice } from '../components/preview-mode-notice';
import { useAuth } from '../context/auth-provider';
import { toAuthErrorMessage } from '../utils/error-message';

const INITIAL: RegisterFormValues = {
  fullName: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
};

/** Patient registration. Asks only for what an account needs — no medical information. */
export function RegisterScreen() {
  const { colors } = useAppTheme();
  const { register } = useAuth();
  const form = useForm({
    initialValues: INITIAL,
    validate: validateRegisterForm,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const iconColor = colors.textPlaceholder;

  const onSubmit = async () => {
    setSubmitError(null);
    if (!form.validateAll()) return;
    setSubmitting(true);
    try {
      await register({
        fullName: form.values.fullName.trim(),
        email: form.values.email.trim(),
        phone: form.values.phone.trim(),
        password: form.values.password,
      });
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenLayout
      icon="person-add-outline"
      title="Create your account"
      subtitle="It only takes a minute. We never ask for medical details here."
      footer={
        <>
          <AppText color="textSecondary">Already have an account?</AppText>
          <GlassButton title="Sign in" variant="ghost" size="sm" onPress={() => router.replace('/login')} />
        </>
      }>
      <PreviewModeNotice message="Carevia's server is not connected yet. Your account is kept on this device only until the app closes. Your password is never saved." />

      <GlassInput
        label="Full name"
        placeholder="e.g. Ayesha Khan"
        value={form.values.fullName}
        onChangeText={(v) => form.setValue('fullName', v)}
        onBlur={() => form.touch('fullName')}
        error={form.errors.fullName}
        leftIcon={<Ionicons name="person-outline" size={ICON_SIZE.sm} color={iconColor} />}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
      />

      <GlassInput
        label="Email address"
        placeholder="name@example.com"
        value={form.values.email}
        onChangeText={(v) => form.setValue('email', v)}
        onBlur={() => form.touch('email')}
        error={form.errors.email}
        leftIcon={<Ionicons name="mail-outline" size={ICON_SIZE.sm} color={iconColor} />}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
      />

      <GlassInput
        label="Phone number"
        placeholder="0300 1234567"
        hint="Include your country code if you are outside Pakistan."
        value={form.values.phone}
        onChangeText={(v) => form.setValue('phone', v)}
        onBlur={() => form.touch('phone')}
        error={form.errors.phone}
        leftIcon={<Ionicons name="call-outline" size={ICON_SIZE.sm} color={iconColor} />}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="next"
      />

      <View style={styles.passwordBlock}>
        <PasswordInput
          label="Password"
          placeholder="Create a password"
          value={form.values.password}
          onChangeText={(v) => form.setValue('password', v)}
          onBlur={() => form.touch('password')}
          error={form.errors.password}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
        />
        <PasswordRequirements password={form.values.password} />
      </View>

      <PasswordInput
        label="Confirm password"
        placeholder="Type your password again"
        value={form.values.confirmPassword}
        onChangeText={(v) => form.setValue('confirmPassword', v)}
        onBlur={() => form.touch('confirmPassword')}
        error={form.errors.confirmPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
      />

      {submitError ? <NoticeBanner tone="danger" title="Could not create your account" message={submitError} /> : null}

      <GlassButton
        title="Create account"
        loading={submitting}
        icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={onSubmit}
      />
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  passwordBlock: {
    gap: spacing.sm,
  },
});

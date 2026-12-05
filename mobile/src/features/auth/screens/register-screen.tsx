import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  GlassButton,
  GlassCard,
  GlassInput,
  ICON_SIZE,
  NoticeBanner,
  PasswordInput,
  SegmentedControl,
} from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { spacing, useAppTheme } from '@/theme';
import { validateRegisterForm, type RegisterFormValues } from '@/validation/auth';

import { AuthScreenLayout } from '../components/auth-screen-layout';
import { PasswordRequirements } from '../components/password-requirements';
import { PreviewModeNotice } from '../components/preview-mode-notice';
import { useAuth } from '../context/auth-provider';
import { authService } from '../services';
import type { AccountType, InvitationInfo } from '../types';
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
  const { register, registerWithInvitation } = useAuth();
  const checkInvitation = (c: string) => authService.checkInvitation(c);
  const form = useForm({
    initialValues: INITIAL,
    validate: validateRegisterForm,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<AccountType>('patient');
  // "I was invited": the invitation code comes first; the account is made for the invited email.
  const [code, setCode] = useState('');
  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const iconColor = colors.textPlaceholder;
  const invited = accountType === 'caregiver';
  const cleanedCode = code.replace(/[\s-]/g, '').toUpperCase();

  const chooseType = (type: AccountType) => {
    setAccountType(type);
    setSubmitError(null);
    if (type === 'patient' && invitation) {
      setInvitation(null);
      form.setValue('email', '');
    }
  };

  const checkCode = async () => {
    setSubmitError(null);
    if (cleanedCode.length !== 6) {
      setSubmitError('The invitation code has 6 letters and numbers.');
      return;
    }
    setChecking(true);
    try {
      const info = await checkInvitation(cleanedCode);
      setInvitation(info);
      form.setValue('email', info.email);
      if (!form.values.fullName) form.setValue('fullName', info.caregiverName);
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
    } finally {
      setChecking(false);
    }
  };

  const onSubmit = async () => {
    setSubmitError(null);
    if (!form.validateAll()) return;
    setSubmitting(true);
    try {
      const details = {
        fullName: form.values.fullName.trim(),
        phone: form.values.phone.trim(),
        password: form.values.password,
      };
      const verifyEmail = invitation
        ? await registerWithInvitation({ ...details, code: cleanedCode })
        : await register({ ...details, accountType: 'patient', email: form.values.email.trim() });
      // A 6-digit code was emailed: the account opens once it is entered.
      if (verifyEmail) {
        setSubmitting(false);
        router.push({ pathname: '/verify-email', params: { email: verifyEmail } });
      }
    } catch (error) {
      setSubmitError(toAuthErrorMessage(error));
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenLayout
      icon="person-add-outline"
      title="Create your account"
      subtitle="It only takes a minute. No medical details needed."
      compact
      footer={
        <>
          <AppText color="textSecondary">Already have an account?</AppText>
          <GlassButton title="Sign in" variant="ghost" size="sm" onPress={() => router.replace('/login')} />
        </>
      }>
      <PreviewModeNotice message="Carevia's server is not connected yet. Your account is kept on this device only until the app closes. Your password is never saved." />

      <View style={styles.roleBlock}>
        <SegmentedControl
          accessibilityLabel="This account is for"
          options={[
            { value: 'patient', label: 'My medicines' },
            { value: 'caregiver', label: 'I was invited' },
          ]}
          value={accountType}
          onChange={chooseType}
        />
        {invited && !invitation ? (
          <AppText variant="caption" color="textSecondary">
            Someone asked you to help with their medicines. Enter the code they sent you to make your caregiver account.
          </AppText>
        ) : null}
      </View>

      {invited && !invitation ? (
        <>
          <GlassInput
            label="Invitation code"
            placeholder="e.g. K7M2QX"
            hint="6 letters and numbers. Each code works once, until it expires."
            value={code}
            onChangeText={setCode}
            leftIcon={<Ionicons name="key-outline" size={ICON_SIZE.sm} color={iconColor} />}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={9}
            returnKeyType="done"
            onSubmitEditing={checkCode}
          />
          {submitError ? <NoticeBanner tone="danger" title="Could not use this code" message={submitError} /> : null}
          <GlassButton
            title="Continue"
            loading={checking}
            icon={<Ionicons name="arrow-forward" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={checkCode}
          />
        </>
      ) : null}

      {invited && invitation ? (
        <GlassCard style={styles.inviteCard}>
          <View style={styles.inviteRow}>
            <Ionicons name="people" size={ICON_SIZE.md} color={colors.primary} />
            <AppText variant="bodyStrong" style={styles.flex}>
              {invitation.patientName} invited you
              {invitation.relationship ? ` as their ${invitation.relationship.toLowerCase()}` : ''}
            </AppText>
          </View>
          <AppText variant="caption" color="textSecondary">
            You will help {invitation.patientName.split(' ')[0]} with their medicines. This code works once and expires{' '}
            {new Date(invitation.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.
          </AppText>
          <GlassButton
            size="sm"
            title="Use a different code"
            variant="ghost"
            onPress={() => {
              setInvitation(null);
              setCode('');
              form.setValue('email', '');
            }}
          />
        </GlassCard>
      ) : null}

      {invited && invitation?.accountExists ? (
        <>
          <NoticeBanner
            tone="info"
            title="You already have an account"
            message={`An account with ${invitation.email} already exists. Sign in, then enter this code in Profile → Caregivers.`}
          />
          <GlassButton title="Sign in" onPress={() => router.replace('/login')} />
        </>
      ) : null}

      {!invited || (invitation && !invitation.accountExists) ? (
        <>
          {/* Name and phone side by side, so the form fits on one screen. */}
          <View style={styles.pair}>
            <View style={styles.flex}>
              <GlassInput
                label="Full name"
                placeholder="e.g. Ahmed Ali"
                value={form.values.fullName}
                onChangeText={(v) => form.setValue('fullName', v)}
                onBlur={() => form.touch('fullName')}
                error={form.errors.fullName}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
              />
            </View>
            <View style={styles.flex}>
              <GlassInput
                label="Phone"
                placeholder="0300 1234567"
                value={form.values.phone}
                onChangeText={(v) => form.setValue('phone', v)}
                onBlur={() => form.touch('phone')}
                error={form.errors.phone}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                returnKeyType="next"
              />
            </View>
          </View>

          <GlassInput
            label="Email address"
            placeholder="name@example.com"
            value={form.values.email}
            onChangeText={(v) => form.setValue('email', v)}
            onBlur={() => form.touch('email')}
            error={form.errors.email}
            editable={!invitation}
            hint={invitation ? 'The invitation was sent to this email.' : undefined}
            leftIcon={<Ionicons name="mail-outline" size={ICON_SIZE.sm} color={iconColor} />}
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
              placeholder="Create a password"
              value={form.values.password}
              onChangeText={(v) => form.setValue('password', v)}
              onBlur={() => form.touch('password')}
              error={form.errors.password}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
            />
            {/* Shown while typing, two rules per line. */}
            {form.values.password ? <PasswordRequirements password={form.values.password} compact /> : null}
          </View>

          <PasswordInput
            label="Confirm password"
            placeholder="Type it again"
            value={form.values.confirmPassword}
            onChangeText={(v) => form.setValue('confirmPassword', v)}
            onBlur={() => form.touch('confirmPassword')}
            error={form.errors.confirmPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={onSubmit}
          />

          {submitError ? (
            <NoticeBanner tone="danger" title="Could not create your account" message={submitError} />
          ) : null}

          <GlassButton
            title="Create account"
            loading={submitting}
            icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={onSubmit}
          />
        </>
      ) : null}
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  pair: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  inviteCard: {
    gap: spacing.sm,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  roleBlock: {
    gap: spacing.sm,
  },
  passwordBlock: {
    gap: spacing.sm,
  },
});

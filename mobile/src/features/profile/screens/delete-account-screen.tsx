import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  IconButton,
  NoticeBanner,
  PasswordInput,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { spacing, useAppTheme } from '@/theme';

import { deleteAccountErrorMessage, deleteMyAccount } from '../services/delete-account';

/**
 * Profile → Delete account. Asks for the password, explains what happens,
 * and confirms once more before anything is deleted.
 */
export function DeleteAccountScreen() {
  const { colors } = useAppTheme();
  const { mode, session, signOut } = useAuth();
  const caregiver = isCaregiverAccount(session?.user);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <GlassHeader
      title="Delete account"
      subtitle={session?.user.email}
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (mode === 'development-preview') {
    return (
      <Screen header={header}>
        <NoticeBanner
          tone="info"
          message="This is a preview: accounts can only be deleted when Carevia’s server is connected."
        />
      </Screen>
    );
  }

  const ask = () => {
    setError(null);
    if (!password) {
      setPasswordError('Enter your password.');
      return;
    }
    setPasswordError(undefined);
    setConfirm(true);
  };

  const onDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteMyAccount(password);
      setConfirm(false);
      // The server already signed this account out everywhere; this clears the phone.
      await signOut();
    } catch (e) {
      setConfirm(false);
      setError(deleteAccountErrorMessage(e));
      setBusy(false);
    }
  };

  const points = caregiver
    ? ['You stop helping the person you care for, and they are told.', 'You are signed out on every device.']
    : [
        'Your caregivers lose access straight away, and invitations you sent stop working.',
        'You are signed out on every device.',
      ];

  return (
    <Screen header={header}>
      <GlassCard>
        <View style={styles.block}>
          <View style={styles.titleRow}>
            <Ionicons name="warning-outline" size={ICON_SIZE.md} color={colors.danger} />
            <AppText variant="heading" color="danger" style={styles.flex}>
              You have 10 days to change your mind
            </AppText>
          </View>
          <AppText>When you delete your Carevia account:</AppText>
          {points.map((p) => (
            <View key={p} style={styles.point}>
              <Ionicons name="ellipse" size={6} color={colors.textSecondary} style={styles.dot} />
              <AppText color="textSecondary" style={styles.flex}>
                {p}
              </AppText>
            </View>
          ))}
          <AppText variant="caption" color="textSecondary">
            Changed your mind? Sign in with your email and password within 10 days and your account comes back. After
            that it is deleted, and you can sign up again with the same email as a new account. We will email you to
            confirm.
          </AppText>
        </View>
      </GlassCard>

      <GlassCard>
        <View style={styles.block}>
          <PasswordInput
            label="Your password"
            placeholder="Enter your password to continue"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setPasswordError(undefined);
            }}
            error={passwordError}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={ask}
          />
          {error ? <NoticeBanner tone="danger" title="Not deleted" message={error} /> : null}
          <GlassButton
            title="Delete my account"
            variant="danger"
            icon={<Ionicons name="trash-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={ask}
          />
          <GlassButton title="Keep my account" variant="outline" disabled={busy} onPress={() => router.back()} />
        </View>
      </GlassCard>

      <GlassModal
        visible={confirm}
        title="Delete your account?"
        closeLabel="Cancel"
        onClose={() => !busy && setConfirm(false)}
        actions={<GlassButton title="Yes, delete it" variant="danger" loading={busy} onPress={onDelete} />}>
        <AppText>
          Your account will be closed and you will be signed out on every device. It is deleted for good after 10 days
          unless you sign in again before then.
        </AppText>
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  point: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  dot: {
    marginTop: 9,
  },
  flex: {
    flex: 1,
  },
});

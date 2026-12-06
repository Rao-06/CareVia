import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Avatar,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  InfoRow,
  LoadingState,
  NoticeBanner,
  ProgressBar,
  Screen,
  SettingsList,
  SettingsRow,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { PlanBadge } from '@/features/plan/components/plan-badge';
import { PlanEntryCard } from '@/features/plan/components/plan-entry-card';
import { usePlan } from '@/features/plan/context/plan-provider';
import { spacing, useAppTheme } from '@/theme';
import { formatLongDate } from '@/utils/date';

import { CareAndHistorySection } from '../components/profile-records';
import { ProfileSection } from '../components/profile-section';
import { Tag } from '../components/tag';
import { genderLabel } from '../constants';
import { useProfile } from '../context/profile-provider';
import { getProfileCompletion } from '../utils/profile-completion';

type OpenDialog = 'none' | 'privacy' | 'logout';

/** Patient profile overview (Profile tab). */
export function ProfileScreen() {
  const { colors } = useAppTheme();
  const { state, reload, mode, justSaved, dismissSavedNotice } = useProfile();
  const { session, signOut } = useAuth();
  const { plan, plansEnabled } = usePlan();
  const caregiver = isCaregiverAccount(session?.user);
  const [dialog, setDialog] = useState<OpenDialog>('none');
  const [signingOut, setSigningOut] = useState(false);

  // The "saved" confirmation shows once, then clears when the patient leaves this tab.
  useFocusEffect(useCallback(() => dismissSavedNotice, [dismissSavedNotice]));

  const header = <GlassHeader large title="Profile" subtitle="Your details and account" />;

  if (state.status === 'loading') {
    return (
      <Screen header={header} edges={['top']}>
        <LoadingState message="Loading your profile…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen header={header} edges={['top']}>
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Profile not available"
          message={`${state.message} Please try again.`}
          action={<GlassButton title="Try again" onPress={reload} />}
        />
      </Screen>
    );
  }

  const { profile } = state;
  const completion = getProfileCompletion(profile);
  const isPreview = mode === 'development-preview' || session?.mode === 'development-preview';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      // Protected routes return the patient to the welcome screen.
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Screen header={header} edges={['top']}>
      {justSaved ? <NoticeBanner tone="success" title="Profile saved" message="Your changes have been saved." /> : null}
      <GlassCard style={styles.summary}>
        <View style={styles.identity}>
          <Avatar name={profile.fullName} uri={profile.avatarUri} size={72} />
          <View style={styles.summaryText}>
            <AppText variant="heading" color="primaryDeep" style={styles.name} numberOfLines={2}>
              {profile.fullName}
            </AppText>
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {profile.email}
            </AppText>
            {profile.phone ? (
              <AppText variant="caption" color="textSecondary">
                {profile.phone}
              </AppText>
            ) : null}
            {plan && !caregiver && plansEnabled ? (
              <View style={styles.planBadge}>
                <PlanBadge code={plan.code} name={plan.name} />
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.completion}>
          <View style={styles.completionLabel}>
            <AppText variant="label">Profile completion</AppText>
            <AppText variant="label" color="primary">
              {completion.done} of {completion.total}
            </AppText>
          </View>
          <ProgressBar
            progress={completion.ratio}
            accessibilityLabel={`Profile ${completion.done} of ${completion.total} details added`}
          />
          {completion.missing.length > 0 ? (
            <AppText variant="caption" color="textSecondary">
              Still to add: {completion.missing.join(', ')}.
            </AppText>
          ) : (
            <AppText variant="caption" color="success">
              All your personal details are added.
            </AppText>
          )}
        </View>

        <GlassButton
          title="Edit profile"
          variant="secondary"
          icon={<Ionicons name="create-outline" size={ICON_SIZE.md} color={colors.primary} />}
          onPress={() => router.push('/edit-profile')}
        />
      </GlassCard>

      {/* Plans are for people who take medicines: caregiver accounts are free. Hidden while Carevia has plans turned off. */}
      {caregiver || !plansEnabled ? null : <PlanEntryCard />}

      <CareAndHistorySection />

      <ProfileSection icon="person-outline" title="Personal information">
        <InfoRow icon="person-circle-outline" label="Full name" value={profile.fullName} />
        <InfoRow
          icon="mail-outline"
          label="Email address"
          value={profile.email}
          accessory={profile.emailVerified ? <Tag label="Verified" tone="success" /> : <Tag label="Not verified yet" tone="warning" />}
        />
        {profile.emailVerified ? null : (
          <GlassButton
            title="Verify email"
            variant="outline"
            size="sm"
            icon={<Ionicons name="mail-unread-outline" size={ICON_SIZE.sm} color={colors.primary} />}
            onPress={() => router.push('/confirm-email')}
          />
        )}
        <InfoRow icon="call-outline" label="Phone number" value={profile.phone} />
        <InfoRow
          icon="calendar-outline"
          label="Date of birth"
          value={profile.dateOfBirth ? formatLongDate(profile.dateOfBirth) : null}
        />
        <InfoRow icon="male-female-outline" label="Gender (optional)" value={genderLabel(profile.gender)} />
        <InfoRow icon="home-outline" label="Address (optional)" value={profile.address} />
      </ProfileSection>

      <ProfileSection
        icon="heart-outline"
        title="Health information"
        description="Optional. Provided by you and not checked by Carevia.">
        <InfoRow icon="water-outline" label="Blood group" value={profile.health.bloodGroup} />
        <AppText variant="caption" color="textSecondary">
          Carevia does not give medical advice. Always follow your doctor or pharmacist.
        </AppText>
      </ProfileSection>

      <ProfileSection icon="settings-outline" title="Settings">
        <SettingsList>
          <SettingsRow
            icon="notifications-outline"
            label="Reminders"
            description="When and how Carevia reminds you"
            onPress={() => router.push('/reminders')}
          />
          <SettingsRow
            icon="lock-closed-outline"
            label="Privacy"
            description="How your information is handled"
            onPress={() => setDialog('privacy')}
          />
          <SettingsRow icon="log-out-outline" label="Log out" tone="danger" onPress={() => setDialog('logout')} />
          {isPreview ? null : (
            <SettingsRow
              icon="trash-outline"
              label="Delete account"
              description="Close your Carevia account for good"
              tone="danger"
              onPress={() => router.push('/delete-account')}
            />
          )}
        </SettingsList>
      </ProfileSection>

      <ProfileSection icon="id-card-outline" title="Account">
        <InfoRow icon="person-outline" label="Account type" value={caregiver ? 'Caregiver' : 'Patient'} />
        <InfoRow
          icon="shield-checkmark-outline"
          label="Sign-in"
          value={isPreview ? 'Development preview (not a real account)' : 'Carevia account'}
        />
      </ProfileSection>

      <GlassModal visible={dialog === 'privacy'} title="Your privacy" onClose={() => setDialog('none')}>
        <AppText>
          Your profile and health details are yours. Carevia only uses them to help you manage your medicines.
        </AppText>
        <AppText>Caregivers only see what you choose to share, and you can remove their access at any time.</AppText>
        <AppText>Carevia never stores your password on this phone.</AppText>
        {isPreview ? (
          <NoticeBanner
            tone="warning"
            title="Development preview"
            message="Right now your details are kept in this phone's memory only. They are not sent anywhere and are cleared when the app closes."
          />
        ) : null}
      </GlassModal>

      <GlassModal
        visible={dialog === 'logout'}
        title="Log out?"
        closeLabel="Stay signed in"
        onClose={() => setDialog('none')}
        actions={<GlassButton title="Log out" variant="danger" loading={signingOut} onPress={handleSignOut} />}>
        <AppText>You will need to sign in again to see your medicines.</AppText>
        {isPreview ? (
          <AppText color="textSecondary">
            In the preview, your profile details will be kept until the app closes.
          </AppText>
        ) : null}
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  summaryText: {
    flex: 1,
    gap: 2,
  },
  planBadge: {
    marginTop: spacing.xs,
  },
  name: {
    fontSize: 20,
    lineHeight: 28,
  },
  completion: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  completionLabel: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});

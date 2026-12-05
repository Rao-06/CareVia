import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { spacing, useAppTheme } from '@/theme';

import { CareLinkCard } from '../components/care-link-card';
import { useCare } from '../context/care-provider';

/** Caregivers home: the people who help me, and the people I help. */
export function CaregiversScreen() {
  const { colors } = useAppTheme();
  const { state, myCaregivers, peopleICareFor, reload } = useCare();
  const [showPast, setShowPast] = useState(false);
  // A caregiver account only helps others: it has no caregivers of its own.
  const caregiverAccount = isCaregiverAccount(useAuth().session?.user);

  // Invitations may have been accepted or expired since this screen was last open.
  useFocusEffect(useCallback(() => reload(), [reload]));

  const current = myCaregivers.filter((l) => l.status === 'active' || l.status === 'pending');
  const past = myCaregivers.filter((l) => l.status !== 'active' && l.status !== 'pending');

  const header = (
    <GlassHeader
      title={caregiverAccount ? 'People I care for' : 'Caregivers'}
      subtitle={caregiverAccount ? 'The people you help with medicines' : 'People who help with medicines'}
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading caregivers…" />
      </Screen>
    );
  }
  if (state.status === 'error') {
    return (
      <Screen header={header}>
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Caregivers not available"
          message={`${state.message} Please try again.`}
          action={<GlassButton title="Try again" onPress={reload} />}
        />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      {caregiverAccount ? null : (
        <>
          <NoticeBanner
            tone="info"
            title="You stay in control"
            message="A caregiver only sees what you allow. You can change what they can do, or remove their access, at any time."
          />

          <GlassCard>
            <AppText variant="heading">People who help me</AppText>
            {current.length === 0 ? (
              <AppText color="textSecondary">
                Invite a family member or carer to see your medicines or help you keep track of your doses.
              </AppText>
            ) : (
              <View style={styles.list}>
                {current.map((link) => (
                  <CareLinkCard
                    key={link.id}
                    link={link}
                    perspective="patient"
                    onPress={() =>
                      router.push({
                        pathname: '/caregivers/[id]',
                        params: { id: link.id },
                      })
                    }
                  />
                ))}
              </View>
            )}
            <GlassButton
              title="Invite a caregiver"
              icon={<Ionicons name="person-add-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
              onPress={() => router.push('/caregivers/invite')}
            />
            {past.length > 0 ? (
              <>
                <GlassButton
                  size="sm"
                  title={showPast ? 'Hide past caregivers' : `Show past caregivers (${past.length})`}
                  variant="ghost"
                  onPress={() => setShowPast((v) => !v)}
                />
                {showPast ? (
                  <View style={styles.list}>
                    {past.map((link) => (
                      <CareLinkCard
                        key={link.id}
                        link={link}
                        perspective="patient"
                        onPress={() =>
                          router.push({
                            pathname: '/caregivers/[id]',
                            params: { id: link.id },
                          })
                        }
                      />
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
          </GlassCard>
        </>
      )}

      <GlassCard>
        <AppText variant="heading">People I help</AppText>
        {peopleICareFor.length === 0 ? (
          <AppText color="textSecondary">
            If someone invited you to help with their medicines, enter the code they sent you.
          </AppText>
        ) : (
          <View style={styles.list}>
            {peopleICareFor.map((link) => (
              <CareLinkCard
                key={link.id}
                link={link}
                perspective="caregiver"
                onPress={() =>
                  router.push({
                    pathname: '/caring/[id]',
                    params: { id: link.id },
                  })
                }
              />
            ))}
          </View>
        )}
        {/* A caregiver account helps one person: no more codes once they have joined someone. */}
        {caregiverAccount && peopleICareFor.length > 0 ? (
          <AppText variant="caption" color="textSecondary">
            A caregiver account helps one person. To help someone else, stop helping first.
          </AppText>
        ) : (
          <GlassButton
            title="I have an invitation code"
            variant="secondary"
            icon={<Ionicons name="key-outline" size={ICON_SIZE.md} color={colors.primary} />}
            onPress={() => router.push('/caregivers/join')}
          />
        )}
      </GlassCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
  },
});

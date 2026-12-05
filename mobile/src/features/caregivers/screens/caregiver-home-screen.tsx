import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  ICON_SIZE,
  LoadingState,
  Screen,
  StatusBadge,
} from '@/components/ui';
import { getDoseStatus } from '@/features/dashboard/logic/dose-status';
import { DashboardHeader } from '@/features/dashboard/components/dashboard-header';
import { useProfile } from '@/features/profile/context/profile-provider';
import { firstNameOf } from '@/features/profile/utils/profile-completion';
import { spacing, useAppTheme } from '@/theme';
import { formatTime } from '@/utils/date';

import { SharedMedicinesCard, SharedPrescriptionsCard } from '../components/shared-records';
import { useCare } from '../context/care-provider';
import { careService } from '../services';
import type { CareLink, PatientView } from '../types';

/**
 * Home for a caregiver account: the people they help, with today's doses
 * (when shared). Reminders for their medicine times come on this phone too
 * (Reminders screen).
 */
export function CaregiverHomeScreen() {
  const { colors } = useAppTheme();
  const { profile } = useProfile();
  const { state, peopleICareFor, reload } = useCare();
  const [now, setNow] = useState(() => new Date());

  useFocusEffect(
    useCallback(() => {
      reload();
      setNow(new Date());
    }, [reload]),
  );

  const fullName = profile?.fullName ?? '';
  const person = peopleICareFor[0];

  return (
    <Screen edges={['top']}>
      <DashboardHeader
        firstName={firstNameOf(fullName)}
        fullName={fullName || 'Caregiver'}
        avatarUri={profile?.avatarUri ?? null}
        now={now}
        onOpenNotifications={() => router.push('/reminders')}
      />

      {state.status === 'loading' ? <LoadingState message="Loading the people you care for…" /> : null}
      {state.status === 'error' ? (
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Something went wrong"
          message={`${state.message} Please try again.`}
          action={<GlassButton title="Try again" onPress={reload} />}
        />
      ) : null}

      {state.status === 'ready' && peopleICareFor.length === 0 ? (
        <GlassCard style={styles.welcome}>
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="people" size={28} color={colors.primary} />
          </View>
          <AppText variant="heading">Join the person you care for</AppText>
          <AppText color="textSecondary">
            Ask them to invite you from their Carevia app (Profile → Caregivers), then enter the 6-character code they
            send you.
          </AppText>
          <GlassButton
            title="Enter invitation code"
            icon={<Ionicons name="key-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={() => router.push('/caregivers/join')}
          />
        </GlassCard>
      ) : null}

      {/* A caregiver account helps one person. */}
      {state.status === 'ready' && person ? <PersonCard key={person.id} link={person} now={now} /> : null}
    </Screen>
  );
}

/** The person: today's doses, their medicines with times, and prescriptions (what they share). */
function PersonCard({ link, now }: { link: CareLink; now: Date }) {
  const { colors } = useAppTheme();
  const { actor } = useCare();
  const [view, setView] = useState<PatientView | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!actor) return;
    let active = true;
    careService
      .getPatientView(actor, link.id, now)
      .then((v) => active && setView(v))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [actor, link.id, now]);

  const open = () => router.push({ pathname: '/caring/[id]', params: { id: link.id } });
  const doses = view?.todayDoses ?? null;
  const next = doses?.find((d) => !d.record && ['upcoming', 'due'].includes(getDoseStatus(d, now)));

  return (
    <>
      <GlassCard>
        <View style={styles.block}>
          <AppText variant="heading">{link.patientName}</AppText>
          {failed ? (
            <AppText color="textSecondary">Their information could not be loaded. Open to try again.</AppText>
          ) : null}
          {!view && !failed ? <AppText color="textSecondary">Loading…</AppText> : null}
          {view && !doses ? (
            <AppText color="textSecondary">
              {link.patientName.split(' ')[0]} has not shared today&apos;s doses with you.
            </AppText>
          ) : null}
          {doses && doses.length === 0 ? <AppText color="textSecondary">No doses planned for today.</AppText> : null}
          {next ? (
            <View style={[styles.next, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="time-outline" size={ICON_SIZE.md} color={colors.primary} />
              <AppText variant="bodyStrong" style={styles.flex}>
                Next: {next.medicineName} at {formatTime(new Date(next.scheduledAt))}
              </AppText>
            </View>
          ) : null}
          {doses?.map((d) => (
            <View key={d.id} style={styles.dose}>
              <AppText style={styles.flex}>
                {formatTime(new Date(d.scheduledAt))} · {d.medicineName}
              </AppText>
              <StatusBadge status={getDoseStatus(d, now)} />
            </View>
          ))}
          <GlassButton
            title={
              link.permissions.recordDoses
                ? 'Mark doses and add medicines'
                : `Open ${link.patientName.split(' ')[0]}'s care`
            }
            onPress={open}
          />
        </View>
      </GlassCard>
      {view?.medicines ? <SharedMedicinesCard medicines={view.medicines} schedules={view.schedules} /> : null}
      {view?.prescriptions ? <SharedPrescriptionsCard prescriptions={view.prescriptions} /> : null}
      <GlassButton
        title="Reminders for their medicines"
        variant="secondary"
        icon={<Ionicons name="alarm-outline" size={ICON_SIZE.md} color={colors.primary} />}
        onPress={() => router.push('/reminders')}
      />
    </>
  );
}

const styles = StyleSheet.create({
  welcome: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: {
    gap: spacing.sm,
  },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
  },
  dose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
});

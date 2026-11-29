import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassModal,
  ICON_SIZE,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { FEATURES } from '@/config/features';
import { useScanAction } from '@/features/prescriptions/components/scan-action';
import { useProfile } from '@/features/profile/context/profile-provider';
import { firstNameOf } from '@/features/profile/utils/profile-completion';
import { radius, spacing, useAppTheme } from '@/theme';

import { DashboardHeader } from '../components/dashboard-header';
import { DayProgressCard } from '../components/day-progress-card';
import { DoseTimeline } from '../components/dose-timeline';
import { NextDoseCard } from '../components/next-dose-card';
import { QuickActions, type QuickAction } from '../components/quick-actions';
import { useTodayDashboard } from '../hooks/use-today-dashboard';

type Dialog = { kind: 'none' } | { kind: 'coming-soon'; label: string };

const FIRST_STEPS = [
  {
    icon: 'add-circle-outline',
    text: 'Add a medicine — or scan your prescription',
  },
  { icon: 'alarm-outline', text: 'Set the times you take it' },
  { icon: 'checkmark-circle-outline', text: 'Mark each dose as taken here' },
] as const;

/** Patient home dashboard (Home tab). */
export function DashboardScreen() {
  const { colors } = useAppTheme();
  const { profile } = useProfile();
  const { openScan } = useScanAction();
  const { state, now, isSample, setSampleMode, retry } = useTodayDashboard();
  const [dialog, setDialog] = useState<Dialog>({ kind: 'none' });

  const fullName = profile?.fullName ?? '';
  const onQuickAction = (action: QuickAction) => {
    // Only modules marked as built in src/config/features.ts act; the rest explain they are coming.
    if (!FEATURES[action.key] || action.href === null) setDialog({ kind: 'coming-soon', label: action.label });
    else if (action.href === 'scan') openScan();
    else router.push(action.href);
  };
  const openAddMedicine = () => router.push('/medicine/new');

  const samplePreviewButton = __DEV__ ? (
    <GlassButton title="Preview with sample data" variant="ghost" size="sm" onPress={() => setSampleMode(true)} />
  ) : null;

  let body: ReactNode;
  if (state.status === 'loading') {
    body = <LoadingState message="Loading today's medicines…" />;
  } else if (state.status === 'error') {
    body = (
      <EmptyState
        tone="danger"
        icon="cloud-offline-outline"
        title="Something went wrong"
        message={`${state.message} Please try again.`}
        action={<GlassButton title="Try again" onPress={retry} />}
      />
    );
  } else if (state.data.medicineCount === 0) {
    body = (
      <GlassCard style={styles.welcome}>
        <View style={[styles.welcomeIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="medkit" size={28} color={colors.primary} />
        </View>
        <AppText variant="heading">Let&apos;s set up your medicines</AppText>
        <AppText color="textSecondary">
          Carevia shows what to take and when, and keeps a record of every dose you mark.
        </AppText>
        <View style={styles.steps}>
          {FIRST_STEPS.map((step, i) => (
            <View key={step.text} style={styles.step}>
              <View style={[styles.stepNumber, { backgroundColor: colors.primary }]}>
                <AppText variant="label" style={{ color: colors.onPrimary }}>
                  {i + 1}
                </AppText>
              </View>
              <AppText style={styles.flex}>{step.text}</AppText>
            </View>
          ))}
        </View>
        <GlassButton
          title="Add your first medicine"
          icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={openAddMedicine}
        />
        <GlassButton
          title="Scan a prescription"
          variant="secondary"
          icon={<Ionicons name="scan-outline" size={ICON_SIZE.md} color={colors.primary} />}
          onPress={openScan}
        />
        {samplePreviewButton}
      </GlassCard>
    );
  } else if (state.data.scheduledMedicineCount === 0) {
    body = (
      <EmptyState
        icon="alarm-outline"
        title="Set times for your medicines"
        message={`You have ${state.data.medicineCount} ${state.data.medicineCount === 1 ? 'medicine' : 'medicines'} without set times. Open a medicine and choose "Set up schedule" so its doses appear here.`}
        action={
          <>
            <GlassButton title="View my medicines" onPress={() => router.navigate('/medicines')} />
            {samplePreviewButton}
          </>
        }
      />
    );
  } else if (state.summary.total === 0) {
    body = (
      <EmptyState
        icon="calendar-clear-outline"
        title="Nothing scheduled today"
        message="None of your medicines have doses planned for today."
        action={
          <GlassButton title="View my medicines" variant="secondary" onPress={() => router.navigate('/medicines')} />
        }
      />
    );
  } else {
    const { summary } = state;
    body = (
      <>
        <NextDoseCard next={summary.nextDose} allDone={summary.due + summary.upcoming === 0} readOnly={isSample} />
        <DayProgressCard summary={summary} />
        <DoseTimeline schedule={summary.schedule} readOnly={isSample} />
      </>
    );
  }

  return (
    <Screen edges={['top']}>
      <DashboardHeader
        firstName={firstNameOf(fullName)}
        fullName={fullName || 'Patient'}
        avatarUri={profile?.avatarUri ?? null}
        now={now}
        onOpenNotifications={() => router.push('/reminders')}
      />

      {isSample ? (
        <View style={styles.sampleBlock}>
          <NoticeBanner
            tone="warning"
            title="Sample data"
            message="These are made-up medicines to preview the dashboard. They are not your real medicines, and they cannot be marked as taken."
          />
          <GlassButton title="Hide sample data" variant="ghost" size="sm" onPress={() => setSampleMode(false)} />
        </View>
      ) : null}

      {body}

      <QuickActions onSelect={onQuickAction} />

      <GlassModal
        visible={dialog.kind === 'coming-soon'}
        title={dialog.kind === 'coming-soon' ? dialog.label : ''}
        closeLabel="OK"
        onClose={() => setDialog({ kind: 'none' })}>
        <AppText>This feature is being built and will be available in a future update of Carevia.</AppText>
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sampleBlock: {
    gap: spacing.xs,
  },
  welcome: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  welcomeIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  steps: {
    gap: spacing.md,
    marginVertical: spacing.xs,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
});

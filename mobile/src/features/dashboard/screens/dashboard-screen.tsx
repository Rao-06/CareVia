import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  EmptyState,
  GlassButton,
  GlassCard,
  ICON_SIZE,
  LoadingState,
  Screen,
} from '@/components/ui';
import { usePendingSuggestions } from '@/features/caregivers/hooks/use-pending-suggestions';
import { breakdownByMedicine, buildHistory } from '@/features/history/logic/build-history';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { useScanAction } from '@/features/prescriptions/components/scan-action';
import { useProfile } from '@/features/profile/context/profile-provider';
import { firstNameOf } from '@/features/profile/utils/profile-completion';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { radius, spacing, useAppTheme } from '@/theme';

import { DashboardHeader } from '../components/dashboard-header';
import { DayProgressCard } from '../components/day-progress-card';
import { DoseTimeline } from '../components/dose-timeline';
import { MedicineAdherenceCard } from '../components/medicine-adherence-card';
import { NextDoseCard } from '../components/next-dose-card';
import { TodayByPeriodCard } from '../components/today-by-period-card';
import { WeekChartCard } from '../components/week-chart-card';
import { EndingSoonCard, WeekStats } from '../components/week-stats';
import { useTodayDashboard } from '../hooks/use-today-dashboard';
import { todayByPeriod } from '../logic/today-by-period';
import { medicinesEndingSoon, summariseWeek } from '../logic/weekly-adherence';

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
  const { state, now, retry } = useTodayDashboard();
  const { suggestions } = usePendingSuggestions();
  const { medicines } = useMedicines();
  const { schedules, log } = useSchedules();

  const fullName = profile?.fullName ?? '';
  const openAddMedicine = () => router.push('/medicine/new');

  // Charts, from the patient's own records whenever there are medicines (also on days with nothing due).
  // The React Compiler memoizes these; no manual useMemo needed.
  let insights: ReactNode = null;
  if (state.status === 'ready' && state.data.medicineCount > 0) {
    const entries = buildHistory({ now, days: 7, schedules, medicines, log });
    const week = summariseWeek(entries, now);
    const hasWeek = state.data.scheduledMedicineCount > 0 || week.counted > 0;
    insights = (
      <>
        <WeekStats week={week} medicineCount={state.data.medicineCount} />
        {hasWeek ? <WeekChartCard week={week} /> : null}
        <MedicineAdherenceCard rows={breakdownByMedicine(entries)} />
        <EndingSoonCard items={medicinesEndingSoon(medicines, now)} />
      </>
    );
  }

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
      </GlassCard>
    );
  } else if (state.data.scheduledMedicineCount === 0) {
    body = (
      <>
        <EmptyState
          icon="alarm-outline"
          title="Set times for your medicines"
          message={`You have ${state.data.medicineCount} ${state.data.medicineCount === 1 ? 'medicine' : 'medicines'} without set times. Open a medicine and choose "Set up schedule" so its doses appear here.`}
          action={<GlassButton title="View my medicines" onPress={() => router.navigate('/medicines')} />}
        />
        {insights}
      </>
    );
  } else if (state.summary.total === 0) {
    body = (
      <>
        <EmptyState
          icon="calendar-clear-outline"
          title="Nothing scheduled today"
          message="None of your medicines have doses planned for today."
          action={
            <GlassButton title="View my medicines" variant="secondary" onPress={() => router.navigate('/medicines')} />
          }
        />
        {insights}
      </>
    );
  } else {
    const { summary } = state;
    body = (
      <>
        <NextDoseCard next={summary.nextDose} allDone={summary.due + summary.upcoming === 0} />
        <DayProgressCard summary={summary} />
        <TodayByPeriodCard periods={todayByPeriod(summary.schedule)} />
        {insights}
        <DoseTimeline schedule={summary.schedule} />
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

      {suggestions.length > 0 ? (
        <GlassCard style={styles.suggestions}>
          <View style={styles.suggestionsRow}>
            <Ionicons name="people-outline" size={ICON_SIZE.md} color={colors.primary} />
            <AppText variant="bodyStrong" style={styles.flex}>
              {suggestions.length === 1
                ? `${suggestions[0]!.caregiverName} sent you something to approve`
                : `Your caregivers sent ${suggestions.length} things to approve`}
            </AppText>
          </View>
          <AppText color="textSecondary">Nothing is added until you keep it.</AppText>
          <GlassButton title="Review" onPress={() => router.push('/suggestions')} />
        </GlassCard>
      ) : null}

      {body}

    </Screen>
  );
}

const styles = StyleSheet.create({
  suggestions: {
    gap: spacing.sm,
  },
  suggestionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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

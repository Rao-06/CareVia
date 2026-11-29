import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import {
  AppText,
  ChipGroup,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  InfoRow,
  LoadingState,
  Screen,
  SegmentedControl,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { spacing } from '@/theme';

import { DoseDetailModal } from '../components/dose-detail-modal';
import { HistoryDoseRow } from '../components/history-dose-row';
import { HistorySummaryCard } from '../components/history-summary-card';
import {
  DAYS_PER_PAGE,
  DEFAULT_HISTORY_PERIOD,
  HISTORY_PERIODS,
  STATUS_FILTERS,
  type HistoryPeriod,
} from '../constants';
import { breakdownByMedicine, buildHistory, countEntries, groupByDay, periodStart } from '../logic/build-history';
import type { HistoryEntry, HistoryStatus } from '../types';
import { dayLabel, shareSummaryText, takenSentence } from '../utils/format';

const CLOCK_TICK_MS = 60_000;
type StatusFilter = Exclude<HistoryStatus, 'due'>;

/**
 * Medication History: every past planned dose and what was recorded for it.
 * Built from the patient's schedules and dose records (see build-history.ts).
 * The medicine filter lives in the route (`/history?medicine=<id>`) so a
 * medicine's detail screen can link straight to its history.
 */
export function HistoryScreen() {
  const { session } = useAuth();
  const user = session?.user ?? null;
  const medicines = useMedicines();
  const schedules = useSchedules();
  const params = useLocalSearchParams<{ medicine?: string }>();
  const medicineFilter = typeof params.medicine === 'string' && params.medicine ? params.medicine : null;

  const [period, setPeriod] = useState<HistoryPeriod>(DEFAULT_HISTORY_PERIOD);
  const [statusFilter, setStatusFilter] = useState<StatusFilter | null>(null);
  const [visibleDays, setVisibleDays] = useState(DAYS_PER_PAGE);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  const { refresh } = schedules;
  useFocusEffect(
    useCallback(() => {
      refresh();
      setNow(new Date());
    }, [refresh]),
  );

  const days = HISTORY_PERIODS.find((p) => p.value === period)?.days ?? 7;

  const allEntries = useMemo(
    () =>
      buildHistory({
        now,
        days,
        schedules: schedules.schedules,
        medicines: medicines.medicines,
        log: schedules.log,
      }),
    [now, days, schedules.schedules, schedules.log, medicines.medicines],
  );

  const medicineEntries = medicineFilter ? allEntries.filter((e) => e.dose.medicineId === medicineFilter) : allEntries;
  const counts = countEntries(medicineEntries);
  const byMedicine = breakdownByMedicine(allEntries);
  const listed = statusFilter ? medicineEntries.filter((e) => e.status === statusFilter) : medicineEntries;
  const dayGroups = groupByDay(listed);
  const shownGroups = dayGroups.slice(0, visibleDays);

  const medicineOptions = byMedicine.map((m) => ({
    value: m.medicineId,
    label: m.name,
  }));
  const filteredName = medicineFilter
    ? (byMedicine.find((m) => m.medicineId === medicineFilter)?.name ?? medicines.getById(medicineFilter)?.name ?? null)
    : null;
  if (medicineFilter && filteredName && !medicineOptions.some((o) => o.value === medicineFilter)) {
    medicineOptions.push({ value: medicineFilter, label: filteredName });
  }

  const choosePeriod = (value: HistoryPeriod) => {
    setPeriod(value);
    setVisibleDays(DAYS_PER_PAGE);
  };
  const chooseMedicine = (value: string | null) => {
    router.setParams({ medicine: value ?? undefined });
    setVisibleDays(DAYS_PER_PAGE);
  };
  const chooseStatus = (value: StatusFilter | null) => {
    setStatusFilter(value);
    setVisibleDays(DAYS_PER_PAGE);
  };
  const clearFilters = () => {
    chooseMedicine(null);
    chooseStatus(null);
  };

  const share = () => {
    const message = shareSummaryText({
      patientName: user?.fullName ?? '',
      from: periodStart(now, days),
      to: now,
      days,
      counts,
      byMedicine: medicineFilter ? [] : byMedicine,
      medicineName: filteredName,
    });
    Share.share({ message, title: 'Medication history summary' }).catch(() => undefined);
  };

  const header = <GlassHeader large title="History" subtitle="What was recorded for your doses" />;

  if (medicines.state.status === 'loading' || schedules.state.status === 'loading') {
    return (
      <Screen header={header} edges={['top']}>
        <LoadingState message="Loading your history…" />
      </Screen>
    );
  }
  if (medicines.state.status === 'error' || schedules.state.status === 'error') {
    return (
      <Screen header={header} edges={['top']}>
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="History could not be loaded"
          message="Please check your connection and try again."
          action={
            <GlassButton
              title="Try again"
              onPress={() => {
                medicines.reload();
                schedules.reload();
              }}
            />
          }
        />
      </Screen>
    );
  }

  const hasPlannedMedicines = schedules.schedules.some((s) => s.type === 'fixed') || schedules.log.length > 0;
  if (!hasPlannedMedicines) {
    return (
      <Screen header={header} edges={['top']}>
        <EmptyState
          icon="time-outline"
          title="No history yet"
          message="Add a medicine and set the times you take it. Each dose you mark as taken or skipped — and any you miss — will appear here."
          action={<GlassButton title="Add a medicine" onPress={() => router.push('/medicine/new')} />}
        />
      </Screen>
    );
  }

  const periodLabel = `${filteredName ? `${filteredName} · ` : ''}Last ${days} days`;

  return (
    <Screen header={header} edges={['top']}>
      <SegmentedControl accessibilityLabel="Period" options={HISTORY_PERIODS} value={period} onChange={choosePeriod} />

      <HistorySummaryCard counts={counts} periodLabel={periodLabel} onShare={share} />

      {byMedicine.length > 0 ? (
        <GlassCard>
          <AppText variant="heading">Filter</AppText>
          {byMedicine.length > 1 || medicineFilter ? (
            <ChipGroup label="Medicine" options={medicineOptions} value={medicineFilter} onChange={chooseMedicine} />
          ) : null}
          <ChipGroup label="Show only" options={STATUS_FILTERS} value={statusFilter} onChange={chooseStatus} />
        </GlassCard>
      ) : null}

      {!medicineFilter && byMedicine.length > 1 ? (
        <GlassCard>
          <AppText variant="heading">By medicine</AppText>
          {byMedicine.map((m) => (
            <InfoRow
              key={m.medicineId}
              icon="medkit-outline"
              label={[m.name, m.strength].filter(Boolean).join(' · ')}
              value={`${takenSentence(m)} · ${m.skipped} skipped · ${m.missed} missed`}
              onPress={() => chooseMedicine(m.medicineId)}
            />
          ))}
        </GlassCard>
      ) : null}

      {dayGroups.length === 0 ? (
        allEntries.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="Nothing in this period"
            message="There are no past planned doses in this period yet. Doses appear here once their time has passed."
          />
        ) : (
          <EmptyState
            icon="filter-outline"
            title="No doses match"
            message="Try another medicine or status."
            action={<GlassButton size="sm" title="Clear filters" variant="secondary" onPress={clearFilters} />}
          />
        )
      ) : (
        shownGroups.map((group) => {
          const c = countEntries(group.entries);
          const parts = [
            c.taken ? `${c.taken} taken` : null,
            c.skipped ? `${c.skipped} skipped` : null,
            c.missed ? `${c.missed} missed` : null,
            c.due ? `${c.due} due` : null,
          ].filter(Boolean);
          return (
            <GlassCard key={group.day}>
              <View style={styles.dayHead}>
                <AppText variant="heading" accessibilityRole="header">
                  {dayLabel(group.day, now)}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {parts.join(' · ')}
                </AppText>
              </View>
              {group.entries.map((entry) => (
                <HistoryDoseRow key={entry.dose.id} entry={entry} onPress={() => setSelected(entry)} />
              ))}
            </GlassCard>
          );
        })
      )}

      {dayGroups.length > shownGroups.length ? (
        <GlassButton
          title="Show earlier days"
          variant="outline"
          onPress={() => setVisibleDays((n) => n + DAYS_PER_PAGE)}
        />
      ) : null}

      <AppText variant="caption" color="textSecondary" align="center">
        Doses of medicines you have stopped only appear if they were marked. Changing a schedule never adds missed doses
        to the past.
      </AppText>

      <DoseDetailModal entry={selected} ownUserId={user?.id ?? null} onClose={() => setSelected(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dayHead: {
    gap: spacing.xs,
  },
});

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';

import { sampleDashboardDataSource } from '../dev/sample-dashboard-data';
import { summariseDay, type DailySummary } from '../logic/daily-summary';
import type { TodayData } from '../types';

const CLOCK_TICK_MS = 60_000;

export type DashboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: TodayData; summary: DailySummary };

type SampleResult = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: TodayData };

/**
 * Today's dashboard data.
 *
 * Real data: today's doses are generated from the patient's medicine
 * schedules (Module 6) for active medicines, combined with the patient's own
 * taken / skipped records.
 *
 * Sample data (development only): clearly labelled made-up doses, so the
 * full dashboard can be previewed.
 *
 * The clock ticks every minute, so an "upcoming" dose becomes "due" and later
 * "missed" without reloading.
 */
export function useTodayDashboard() {
  const { session } = useAuth();
  const user = session?.user ?? null;
  const medicines = useMedicines();
  const schedules = useSchedules();
  const [now, setNow] = useState(() => new Date());
  const [useSample, setUseSample] = useState(false);
  const [sampleAttempt, setSampleAttempt] = useState(0);
  const [sample, setSample] = useState<SampleResult>({ status: 'loading' });

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Coming back to Home: pick up doses marked elsewhere (e.g. by a caregiver).
  const { refresh } = schedules;
  useFocusEffect(
    useCallback(() => {
      refresh();
      setNow(new Date());
    }, [refresh]),
  );

  useEffect(() => {
    if (!useSample || !user) return;
    let active = true;
    sampleDashboardDataSource
      .getToday(user, new Date())
      .then((data) => active && setSample({ status: 'ready', data }))
      .catch(() => active && setSample({ status: 'error' }));
    return () => {
      active = false;
    };
  }, [useSample, user, sampleAttempt]);

  const state = useMemo<DashboardState>(() => {
    if (useSample) {
      if (sample.status === 'ready') {
        return {
          status: 'ready',
          data: sample.data,
          summary: summariseDay(sample.data.doses, now),
        };
      }
      if (sample.status === 'error')
        return {
          status: 'error',
          message: 'The sample data could not be loaded.',
        };
      return { status: 'loading' };
    }

    if (medicines.state.status === 'loading' || schedules.state.status === 'loading') return { status: 'loading' };
    if (medicines.state.status === 'error' || schedules.state.status === 'error') {
      return {
        status: 'error',
        message: "Today's medicines could not be loaded.",
      };
    }
    const active = medicines.medicines.filter((m) => m.status === 'active');
    const activeIds = new Set(active.map((m) => m.id));
    const data: TodayData = {
      medicineCount: active.length,
      scheduledMedicineCount: schedules.schedules.filter((s) => s.type === 'fixed' && activeIds.has(s.medicineId))
        .length,
      doses: dosesForDay(now, schedules.schedules, new Map(active.map((m) => [m.id, m])), schedules.records),
    };
    return { status: 'ready', data, summary: summariseDay(data.doses, now) };
  }, [
    useSample,
    sample,
    medicines.state,
    medicines.medicines,
    schedules.state,
    schedules.schedules,
    schedules.records,
    now,
  ]);

  const { reload: reloadMedicines } = medicines;
  const { reload: reloadSchedules } = schedules;
  const retry = useCallback(() => {
    if (useSample) {
      setSample({ status: 'loading' });
      setSampleAttempt((n) => n + 1);
    } else {
      reloadMedicines();
      reloadSchedules();
    }
  }, [useSample, reloadMedicines, reloadSchedules]);

  const setSampleMode = useCallback((on: boolean) => {
    setSample({ status: 'loading' });
    setUseSample(on);
  }, []);

  return { state, now, isSample: useSample, setSampleMode, retry };
}

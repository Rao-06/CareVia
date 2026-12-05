import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';

import { summariseDay, type DailySummary } from '../logic/daily-summary';
import type { TodayData } from '../types';

const CLOCK_TICK_MS = 60_000;

export type DashboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: TodayData; summary: DailySummary };

/**
 * Today's dashboard data.
 *
 * Real data: today's doses are generated from the patient's medicine
 * schedules (Module 6) for active medicines, combined with the patient's own
 * taken / skipped records.
 *
 * Only the patient's own data is shown: a new account (no medicines yet)
 * sees the first-steps card (add a medicine or scan a prescription).
 *
 * The clock ticks every minute, so an "upcoming" dose becomes "due" and later
 * "missed" without reloading.
 */
export function useTodayDashboard() {
  const medicines = useMedicines();
  const schedules = useSchedules();
  const [now, setNow] = useState(() => new Date());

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

  const real = useMemo<DashboardState>(() => {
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
  }, [medicines.state, medicines.medicines, schedules.state, schedules.schedules, schedules.records, now]);

  const { reload: reloadMedicines } = medicines;
  const { reload: reloadSchedules } = schedules;
  const retry = useCallback(() => {
    reloadMedicines();
    reloadSchedules();
  }, [reloadMedicines, reloadSchedules]);

  return { state: real, now, retry };
}

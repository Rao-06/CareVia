import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/context/auth-provider';

import { planService } from '../services';
import type { PlanCode, PlanDataMode, PlanFeature, PlanOverview, PlanSummary, UserPlan } from '../types';

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | ({ status: 'ready' } & PlanOverview);

interface PlanContextValue {
  state: LoadState;
  /** The loaded plan, or null while loading or after an error. */
  plan: UserPlan | null;
  /** Both plans' details (name, price, benefits, features). Empty until loaded. */
  plans: PlanSummary[];
  /** True only when the plan has loaded and is Premium. */
  isPremium: boolean;
  /**
   * False when Carevia turned plans off: everything is free, so plan cards,
   * prices and upgrade messages are hidden. True while loading.
   */
  plansEnabled: boolean;
  /**
   * Whether to offer a Premium-only feature. False until the plan has loaded
   * (fail closed). For showing the right screens only: the server checks
   * every Premium-only action again.
   */
  can: (feature: PlanFeature) => boolean;
  mode: PlanDataMode;
  reload: () => void;
  /** Development preview only (undefined with the backend): switch the demo plan. */
  setDemoPlan?: (code: PlanCode) => Promise<void>;
}

const PlanContext = createContext<PlanContextValue | null>(null);

/**
 * Loads the signed-in account's plan and shares it with every screen.
 * Mounted by src/app/(app)/_layout.tsx, so it is discarded on sign-out.
 * Refreshes when the app returns to the foreground, so Premium given by an
 * administrator appears without signing out.
 */
export function PlanProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const refreshing = useRef(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    planService
      .get(userId)
      .then((overview) => active && setState({ status: 'ready', ...overview }))
      .catch(() => active && setState({ status: 'error', message: 'Your plan could not be loaded.' }));
    return () => {
      active = false;
    };
  }, [userId, attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  // Quiet refresh: keep showing the current plan; replace it when the answer arrives.
  const refresh = useCallback(() => {
    if (!userId || refreshing.current) return;
    refreshing.current = true;
    planService
      .get(userId)
      .then((overview) => setState({ status: 'ready', ...overview }))
      .catch(() => undefined) // keep what we have; the next refresh tries again
      .finally(() => {
        refreshing.current = false;
      });
  }, [userId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const setDemoPlan = useMemo(() => {
    const change = planService.setDemoPlan;
    if (!change || !userId) return undefined;
    return async (code: PlanCode) => {
      const overview = await change(userId, code);
      setState({ status: 'ready', ...overview });
    };
  }, [userId]);

  const plan = state.status === 'ready' ? state.plan : null;
  const plans = useMemo(() => (state.status === 'ready' ? state.plans : []), [state]);
  const can = useCallback((feature: PlanFeature) => Boolean(plan?.features[feature]), [plan]);
  const plansEnabled = plan?.plansEnabled !== false;

  const value = useMemo<PlanContextValue>(
    () => ({
      state,
      plan,
      plans,
      isPremium: plan?.code === 'premium',
      plansEnabled,
      can,
      mode: planService.mode,
      reload,
      setDemoPlan,
    }),
    [state, plan, plans, plansEnabled, can, reload, setDemoPlan],
  );

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const context = useContext(PlanContext);
  if (!context) throw new Error('usePlan must be used inside <PlanProvider>.');
  return context;
}

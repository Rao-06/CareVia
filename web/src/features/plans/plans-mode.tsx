import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getPlans } from './api';

/**
 * Whether plans are on (Plans page switch). When a super administrator turns
 * them off, every feature is free for everyone, so the dashboard hides what
 * only matters with plans: plan and Premium pages, subscription and sales
 * figures, and plan columns. Display only: the backend decides what the app
 * allows. Treated as on while loading or if it can't be loaded.
 */
interface PlansMode {
  plansEnabled: boolean;
  /** Reads the switch again (after it changed on the Plans page). */
  refresh: () => void;
}

const PlansModeContext = createContext<PlansMode>({ plansEnabled: true, refresh: () => undefined });

export function PlansModeProvider({ children }: { children: ReactNode }) {
  const [plansEnabled, setPlansEnabled] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getPlans(controller.signal)
      .then((r) => setPlansEnabled(r.plansEnabled !== false))
      .catch(() => undefined);
    return () => controller.abort();
  }, [version]);

  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  const value = useMemo(() => ({ plansEnabled, refresh }), [plansEnabled, refresh]);
  return <PlansModeContext.Provider value={value}>{children}</PlansModeContext.Provider>;
}

export const usePlansMode = () => useContext(PlansModeContext);

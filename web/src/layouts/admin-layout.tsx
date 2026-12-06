import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { Gift } from 'lucide-react';

import { MENU_BUTTON_ID, TopBar } from '@/components/header/top-bar';
import { Sidebar, SIDEBAR_CLOSE_ID, SidebarDrawer } from '@/components/sidebar/sidebar';
import { isPlanPage } from '@/config/navigation';
import { PlansModeProvider, usePlansMode } from '@/features/plans/plans-mode';
import { usePageMeta } from '@/hooks/use-page-meta';
import { useStoredState } from '@/hooks/use-stored-state';

/** The sidebar shows as a fixed column from Tailwind's lg breakpoint (64rem); below it, a drawer. */
const DESKTOP = '(min-width: 64rem)';

/** Moves focus once React has shown the element (after a state change). */
const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/**
 * The frame around every signed-in page: sidebar, top bar, and the page
 * itself in <main>.
 *
 * Desktop: the sidebar is open until the admin closes it with its X; the
 * top bar's menu button (shown only while it is closed) opens it again. The
 * choice is remembered in this browser. Smaller screens: the menu button
 * opens the sidebar as a drawer over the page.
 */
export function AdminLayout() {
  return (
    <PlansModeProvider>
      <Frame />
    </PlansModeProvider>
  );
}

/** A plan page while plans are off: say why it is empty, and where to turn plans back on. */
function PlansOffNotice() {
  return (
    <div className="mx-auto mt-10 flex max-w-lg flex-col items-center gap-3 rounded-card bg-surface p-8 text-center shadow-card ring-1 ring-line">
      <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-mint text-primary [&_svg]:size-6">
        <Gift />
      </span>
      <h1 className="text-xl font-extrabold text-ink">Plans are turned off</h1>
      <p className="text-sm text-ink-secondary">
        Carevia is free for everyone right now, so plans, subscriptions and sales are hidden. Records already saved are kept. A super administrator can
        turn plans back on from the Plans page.
      </p>
      <Link to="/plans" className="focus-ring rounded font-bold text-primary underline">
        Go to Plans
      </Link>
    </div>
  );
}

function Frame() {
  const { plansEnabled } = usePlansMode();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useStoredState<boolean>('sidebar-open', true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const { title } = usePageMeta();

  useEffect(() => {
    document.title = title ? `${title} · Carevia Admin` : 'Carevia Admin';
  }, [title]);

  const openMenu = useCallback(() => {
    if (window.matchMedia(DESKTOP).matches) {
      setSidebarOpen(true);
      focusSoon(SIDEBAR_CLOSE_ID);
    } else {
      setDrawerOpen(true);
    }
  }, [setSidebarOpen]);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
    focusSoon(MENU_BUTTON_ID);
  }, [setSidebarOpen]);

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="focus-ring sr-only z-50 rounded-xl bg-surface px-4 py-2 font-semibold text-primary shadow-floating focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>

      <Sidebar open={sidebarOpen} onClose={closeSidebar} />
      <SidebarDrawer open={drawerOpen} onClose={closeDrawer} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenMenu={openMenu} sidebarOpen={sidebarOpen} menuOpen={drawerOpen} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
          {!plansEnabled && isPlanPage(pathname) ? <PlansOffNotice /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}

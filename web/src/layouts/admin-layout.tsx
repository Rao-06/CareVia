import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router';

import { MENU_BUTTON_ID, TopBar } from '@/components/header/top-bar';
import { Sidebar, SIDEBAR_CLOSE_ID, SidebarDrawer } from '@/components/sidebar/sidebar';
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
          <Outlet />
        </main>
      </div>
    </div>
  );
}

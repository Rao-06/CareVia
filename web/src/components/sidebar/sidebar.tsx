import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { X } from 'lucide-react';

import { NAVIGATION } from '@/config/navigation';
import { useCurrentAdmin } from '@/features/auth/admin-session';
import { usePlansMode } from '@/features/plans/plans-mode';
import { cn } from '@/utils/cn';

/** id of the sidebar's close button, so focus can be moved to it when it opens. */
export const SIDEBAR_CLOSE_ID = 'sidebar-close';

const SURFACE = 'bg-gradient-to-b from-primary-deep via-primary-deep to-primary';

function Brand() {
  return (
    <NavLink to="/" className="focus-ring flex min-w-0 items-center gap-3 rounded-xl py-1 pr-2" aria-label="Carevia Admin, dashboard">
      <img src="/favicon.svg" alt="" width={36} height={36} className="shrink-0 rounded-[10px] ring-1 ring-white/15" />
      <span className="min-w-0 leading-none">
        <span className="block text-[17px] font-extrabold tracking-tight text-white">Carevia</span>
        <span className="mt-1 block text-[10.5px] font-bold tracking-[0.18em] text-white/55 uppercase">Admin</span>
      </span>
    </NavLink>
  );
}

/** Branding and the close (X) button, the same in the desktop sidebar and the mobile drawer. */
function SidebarHeader({ onClose, closeId }: { onClose: () => void; closeId?: string }) {
  return (
    <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 pr-3 pl-4">
      <Brand />
      <button
        id={closeId}
        type="button"
        onClick={onClose}
        aria-label="Close sidebar"
        title="Close sidebar"
        className="focus-ring grid size-9 shrink-0 place-items-center rounded-xl text-white/70 transition-colors hover:bg-white/10 hover:text-white">
        <X aria-hidden="true" className="size-[18px]" />
      </button>
    </div>
  );
}

/** The section headings and links. Shared by the desktop sidebar and the mobile drawer. */
function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const superAdmin = useCurrentAdmin().role === 'super_admin';
  const { plansEnabled } = usePlansMode();
  // Keep the current page's link in view on short screens.
  useEffect(() => {
    ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname]);

  return (
    <nav
      ref={ref}
      aria-label="Primary"
      className="flex-1 overflow-y-auto overscroll-contain px-3 pt-4 pb-6 [scrollbar-color:rgb(255_255_255/0.25)_transparent] [scrollbar-width:thin]">
      {NAVIGATION.map((section, i) => (
        <div key={section.label} className={cn(i > 0 && 'mt-5')}>
          <p className="mb-2 px-3 text-[10.5px] font-bold tracking-[0.14em] text-white/45 uppercase">{section.label}</p>
          <ul className="flex flex-col gap-1">
            {section.items.filter((item) => (superAdmin || !item.superAdminOnly) && (plansEnabled || !item.planRelated)).map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'focus-ring flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors',
                      isActive ? 'bg-white font-bold text-primary-deep shadow-button' : 'font-semibold text-white/80 hover:bg-white/10 hover:text-white',
                    )
                  }>
                  {({ isActive }) => (
                    <>
                      <item.icon aria-hidden="true" className={cn('size-[18px] shrink-0', isActive ? 'text-emerald' : 'text-white/70')} />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Desktop sidebar (lg and up). Open, or closed completely with the X; the
 * menu button in the top bar opens it again. Closed, it takes no space and
 * is `inert`, so keyboard and screen-reader users skip it too.
 */
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <aside
      aria-label="Sidebar"
      inert={!open}
      className={cn(
        'no-print sticky top-0 hidden h-screen shrink-0 overflow-hidden duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] lg:block',
        // Visible at once when opening (so focus can move in); hidden only after the slide when closing.
        open ? 'visible w-64 transition-[width]' : 'invisible w-0 transition-[width,visibility]',
      )}>
      {/* Fixed width inside, so the links don't squeeze while the width animates. */}
      <div className={cn('flex h-full w-64 flex-col', SURFACE)}>
        <SidebarHeader onClose={onClose} closeId={SIDEBAR_CLOSE_ID} />
        <NavList />
      </div>
    </aside>
  );
}

/**
 * Mobile and tablet drawer (below lg). Built on the native <dialog>, so focus
 * stays inside while it is open, Esc or a tap outside closes it, and focus
 * returns to the menu button afterwards. Closes itself after navigating.
 */
export function SidebarDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Navigating (including back/forward) closes the drawer.
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  return (
    <dialog
      ref={ref}
      aria-label="Navigation"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-[min(17rem,85vw)] max-w-none bg-transparent p-0 open:animate-slide-in-left lg:hidden">
      {/* Only rendered while open, so the page never holds a second, hidden copy of the links. */}
      {open ? (
        <div className={cn('flex h-full flex-col shadow-floating', SURFACE)}>
          <SidebarHeader onClose={onClose} />
          <NavList onNavigate={onClose} />
        </div>
      ) : null}
    </dialog>
  );
}

import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Menu, Search } from 'lucide-react';

import { IconButton } from '@/components/ui';
import { cn } from '@/utils/cn';

import { ProfileMenu } from './profile-menu';

export const MENU_BUTTON_ID = 'open-navigation';

/**
 * The bar across the top of every admin page: the menu button, user search
 * and the admin's profile menu. The menu button shows on small screens
 * (it opens the drawer) and on desktop only while the sidebar is closed.
 *
 * Search looks up accounts by name or email: it opens All users with the
 * search filled in. It never searches medical records.
 */
export function TopBar({ onOpenMenu, sidebarOpen, menuOpen }: { onOpenMenu: () => void; sidebarOpen: boolean; menuOpen: boolean }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/users?search=${encodeURIComponent(q)}`);
    setQuery('');
  }

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur-md sm:px-6">
      <IconButton
        id={MENU_BUTTON_ID}
        label="Open navigation"
        icon={<Menu />}
        onClick={onOpenMenu}
        aria-expanded={menuOpen}
        className={cn('-ml-1 text-primary-deep hover:bg-mint', sidebarOpen && 'lg:hidden')}
      />

      <form role="search" onSubmit={submit} className="min-w-0 flex-1">
        <label className="relative block max-w-md">
          <span className="sr-only">Search users by name or email</span>
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users"
            maxLength={120}
            className="focus-ring h-10 w-full rounded-xl bg-surface-sunken pr-3 pl-10 text-sm text-ink ring-1 ring-line placeholder:text-ink-muted hover:ring-primary/30 focus-visible:bg-surface"
          />
        </label>
      </form>

      <ProfileMenu />
    </header>
  );
}

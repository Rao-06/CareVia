import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { ChevronDown, LogOut, Settings } from 'lucide-react';

import { useToast } from '@/components/feedback';
import { Avatar } from '@/components/ui';
import { useAdminSession, useCurrentAdmin } from '@/features/auth/admin-session';
import { ROLE_LABELS } from '@/services/api';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/format';

/** The signed-in admin's name, role and menu (settings, sign out). Keyboard: Enter/Space/↓ opens, ↑/↓ move, Esc closes. */
export function ProfileMenu() {
  const admin = useCurrentAdmin();
  const { signOut } = useAdminSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  // Close on a click outside.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  // Focus the first item when it opens.
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function onMenuKey(e: KeyboardEvent) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch {
      toast.show('You could not be signed out. Check your connection and try again.', 'error');
      setSigningOut(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="focus-ring flex items-center gap-2.5 rounded-xl py-1.5 pr-2 pl-1.5 transition-colors hover:bg-mint">
        <Avatar name={admin.fullName} size="sm" />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-40 truncate text-sm leading-tight font-bold text-ink">{admin.fullName}</span>
          <span className="block text-xs leading-tight text-ink-secondary">{ROLE_LABELS[admin.role]}</span>
        </span>
        <ChevronDown aria-hidden="true" className={cn('size-4 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKey}
          className="absolute right-0 z-40 mt-2 w-72 origin-top-right animate-pop-in rounded-2xl bg-surface p-2 shadow-floating ring-1 ring-line">
          <div className="border-b border-line px-3 pt-2 pb-3">
            <p className="truncate text-sm font-bold text-ink">{admin.fullName}</p>
            <p className="truncate text-sm text-ink-secondary">{admin.email}</p>
            <p className="mt-2 text-xs text-ink-secondary">
              Previous sign-in: <span className="font-semibold text-ink">{admin.lastLoginAt ? formatDateTime(admin.lastLoginAt) : 'none'}</span>
            </p>
          </div>
          <div className="pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate('/settings');
              }}
              className="focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink hover:bg-mint focus-visible:bg-mint">
              <Settings aria-hidden="true" className="size-[18px] text-ink-muted" />
              Settings
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={handleSignOut}
              className="focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger hover:bg-danger-soft focus-visible:bg-danger-soft disabled:opacity-60">
              <LogOut aria-hidden="true" className="size-[18px]" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

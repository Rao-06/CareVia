import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * A panel that slides in from the right, for longer edit forms (e.g. a
 * plan). Built on the native <dialog> like Modal: focus stays inside, Esc and
 * a click outside call onClose (unless busy), and focus returns to the
 * button that opened it.
 */
export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Buttons pinned to the bottom. */
  footer?: ReactNode;
  busy?: boolean;
}

export function Drawer({ open, onClose, title, description, children, footer, busy = false }: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={open ? titleId : undefined}
      aria-describedby={open && description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-none w-[min(36rem,100vw)] max-w-none overflow-hidden bg-transparent p-0 text-ink open:animate-slide-in-right">
      {open ? (
        <div className="flex h-full flex-col bg-surface shadow-floating">
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-ink">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="mt-1 text-sm text-ink-secondary">
                  {description}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
              className="focus-ring -mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-mint hover:text-primary disabled:opacity-50">
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          </header>
          {/* min-h-0: only this part scrolls; without it the panel itself scrolls too (a second scrollbar). */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-surface-sunken px-6 py-4">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}

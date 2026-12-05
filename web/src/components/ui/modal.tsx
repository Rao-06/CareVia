import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';

import { cn } from '@/utils/cn';

import { Button } from './button';
import { Field, Input } from './field';

export interface ModalProps {
  open: boolean;
  /** Called on Esc, the close button or a click outside. Set `open` to false in it. */
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons along the bottom. */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** While true (e.g. saving), Esc and outside clicks don't close it. */
  busy?: boolean;
}

/**
 * Dialog built on the native <dialog> element: the browser traps focus inside
 * it, closes it on Esc, makes the page behind it inert and returns focus to
 * the button that opened it.
 */
export function Modal({ open, onClose, title, description, children, footer, size = 'md', busy = false }: ModalProps) {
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
      // Only while open: a closed dialog has no title element to point to.
      aria-labelledby={open ? titleId : undefined}
      aria-describedby={open && description ? descriptionId : undefined}
      // Esc: stop the browser closing it itself, so React state stays the source of truth.
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      // A click on the backdrop lands on the <dialog> element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] overflow-hidden rounded-card bg-surface p-0 text-ink shadow-floating open:animate-pop-in',
        size === 'sm' && 'max-w-md',
        size === 'md' && 'max-w-lg',
        size === 'lg' && 'max-w-3xl',
      )}>
      {open ? (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex shrink-0 items-start justify-between gap-4 px-6 pt-6">
            <div>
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
          {children ? <div className="min-h-0 overflow-y-auto px-6 py-4">{children}</div> : <div className="h-4" />}
          {footer ? (
            <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-surface-sunken px-6 py-4">{footer}</footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onCancel: () => void;
  /** Runs the action. While its promise is pending the dialog shows a spinner; if it rejects, the message is shown. */
  onConfirm: () => Promise<void> | void;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** 'danger' for destructive actions (deactivate, delete). */
  tone?: 'danger' | 'primary';
  /**
   * For the most serious actions (deleting an account): the administrator
   * must type this exact text, e.g. the user's email, before confirming.
   */
  requireText?: string;
}

/** "Are you sure?" for every destructive or important action. */
export function ConfirmDialog({ open, onCancel, onConfirm, title, message, confirmLabel, tone = 'danger', requireText }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  // Start fresh every time it opens.
  useEffect(() => {
    if (open) {
      setBusy(false);
      setError(null);
      setTyped('');
    }
  }, [open]);

  const matches = !requireText || typed.trim().toLowerCase() === requireText.trim().toLowerCase();

  async function confirm() {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The action could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onCancel}
      busy={busy}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone} onClick={confirm} loading={busy} disabled={!matches}>
            {confirmLabel}
          </Button>
        </>
      }>
      <div className="flex gap-3">
        {tone === 'danger' ? (
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
            <AlertTriangle className="size-5" />
          </span>
        ) : null}
        <div className="min-w-0 flex-1 text-sm text-ink-secondary">{message}</div>
      </div>
      {requireText ? (
        <Field label={`Type “${requireText}” to confirm`} className="mt-4">
          {({ id }) => (
            <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy} />
          )}
        </Field>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}

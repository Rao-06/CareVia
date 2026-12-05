import { useState, type FormEvent, type ReactNode } from 'react';

import { Button, Field, Modal, Textarea } from '@/components/ui';
import { ApiError } from '@/services/api';

/**
 * A confirmation that needs a written reason (cancel Premium, void a
 * payment). The reason is stored with the record and in the audit log.
 */
export function ReasonDialog({
  title,
  message,
  confirmLabel,
  reasonLabel = 'Reason',
  onClose,
  onConfirm,
}: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  reasonLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 5) {
      setError('Write a short reason (at least 5 characters).');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'This could not be done.');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={title}
      description={message}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Keep it
          </Button>
          <Button variant="danger" type="submit" form="reason-form" loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }>
      <form id="reason-form" noValidate onSubmit={submit} className="flex flex-col gap-3">
        {formError ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
            {formError}
          </p>
        ) : null}
        <Field label={reasonLabel} required error={error ?? undefined} hint="Saved with the record and in the audit log.">
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              value={reason}
              maxLength={300}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className="min-h-20"
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

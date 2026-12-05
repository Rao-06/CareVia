import { useState, type FormEvent, type ReactNode } from 'react';
import { Ban, Eye, Pencil, RotateCcw, Trash2 } from 'lucide-react';

import { useToast } from '@/components/feedback';
import { Button, ConfirmDialog, Field, Input, Modal, type ActionMenuItem } from '@/components/ui';
import { useCurrentAdmin } from '@/features/auth/admin-session';
import { ApiError } from '@/services/api';

import { deactivateUser, deleteUser, reactivateUser, updateUser, type UserDetail, type UserListItem } from './api';

type Target = Pick<UserListItem, 'id' | 'fullName' | 'email' | 'status'> & Partial<Pick<UserDetail, 'phone'>>;
type Dialog = { kind: 'edit' | 'deactivate' | 'reactivate' | 'delete'; user: Target } | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Everything an admin can do to an account, with its dialogs, shared by the
 * users list and the user details page. The backend checks every action
 * again (role, status, confirmation); the UI just doesn't offer what would
 * be refused.
 *
 * `onChanged` runs after a successful change, e.g. to reload the list.
 * `loadForEdit` fetches fields the list doesn't have (phone).
 */
export function useUserActions(onChanged: (user: UserDetail) => void, loadForEdit?: (id: string) => Promise<UserDetail>) {
  const admin = useCurrentAdmin();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const canDelete = admin.role === 'super_admin';

  async function openEdit(user: Target) {
    if (user.phone === undefined && loadForEdit) {
      try {
        const full = await loadForEdit(user.id);
        setDialog({ kind: 'edit', user: full });
      } catch (e) {
        toast.show(e instanceof ApiError ? e.message : 'This user could not be loaded.', 'error');
      }
      return;
    }
    setDialog({ kind: 'edit', user });
  }

  /** Menu items for one account, in a fixed order. `view` adds "View details". */
  function menuItems(user: Target, view?: () => void): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    if (view) items.push({ label: 'View details', icon: <Eye />, onSelect: view });
    if (user.status === 'deleted') return items;
    items.push({ label: 'Edit details', icon: <Pencil />, onSelect: () => void openEdit(user) });
    if (user.status === 'active') items.push({ label: 'Deactivate', icon: <Ban />, onSelect: () => setDialog({ kind: 'deactivate', user }) });
    if (user.status === 'deactivated') items.push({ label: 'Reactivate', icon: <RotateCcw />, onSelect: () => setDialog({ kind: 'reactivate', user }) });
    if (canDelete) items.push({ label: 'Delete account', icon: <Trash2 />, tone: 'danger', onSelect: () => setDialog({ kind: 'delete', user }) });
    return items;
  }

  const dialogs: ReactNode = (
    <>
      {dialog?.kind === 'edit' ? (
        <EditUserModal
          user={dialog.user}
          onClose={close}
          onSaved={(saved) => {
            close();
            toast.show(`${saved.fullName}’s details were saved.`);
            onChanged(saved);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={dialog?.kind === 'deactivate'}
        onCancel={close}
        title="Deactivate this account?"
        confirmLabel="Deactivate"
        message={
          <>
            <strong className="text-ink">{dialog?.user.fullName}</strong> ({dialog?.user.email}) will be signed out on every device and won’t be
            able to sign in until the account is reactivated. Their information is kept.
          </>
        }
        onConfirm={async () => {
          const saved = await deactivateUser(dialog!.user.id);
          close();
          toast.show(`${saved.fullName}’s account was deactivated.`);
          onChanged(saved);
        }}
      />

      <ConfirmDialog
        open={dialog?.kind === 'reactivate'}
        onCancel={close}
        tone="primary"
        title="Reactivate this account?"
        confirmLabel="Reactivate"
        message={
          <>
            <strong className="text-ink">{dialog?.user.fullName}</strong> will be able to sign in again.
          </>
        }
        onConfirm={async () => {
          const saved = await reactivateUser(dialog!.user.id);
          close();
          toast.show(`${saved.fullName}’s account was reactivated.`);
          onChanged(saved);
        }}
      />

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onCancel={close}
        title="Delete this account?"
        confirmLabel="Delete account"
        requireText={dialog?.user.email}
        message={
          <div className="flex flex-col gap-2">
            <p>
              <strong className="text-ink">{dialog?.user.fullName}</strong> will be signed out everywhere and will no longer be able to use
              Carevia. Their caregiver connections and pending invitations will be closed.
            </p>
            <p>
              The account’s records are kept, not erased, and this action is recorded in the audit log. Use Deactivate instead if the
              person may come back.
            </p>
          </div>
        }
        onConfirm={async () => {
          const saved = await deleteUser(dialog!.user.id, dialog!.user.email);
          close();
          const ended = saved.caregiverConnectionsEnded;
          toast.show(`${saved.fullName}’s account was deleted${ended ? ` and ${ended} caregiver link${ended === 1 ? ' was' : 's were'} closed` : ''}.`);
          onChanged(saved);
        }}
      />
    </>
  );

  return { menuItems, dialogs, openEdit, open: setDialog, canDelete };
}

function EditUserModal({ user, onClose, onSaved }: { user: Target; onClose: () => void; onSaved: (u: UserDetail) => void }) {
  const [form, setForm] = useState({ fullName: user.fullName, email: user.email, phone: user.phone ?? '' });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (form.fullName.trim().length < 2) next.fullName = 'Enter the full name (at least 2 characters).';
    if (form.fullName.trim().length > 80) next.fullName = 'Use 80 characters or fewer.';
    if (!EMAIL.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.phone.trim().length > 20) next.phone = 'Use 20 characters or fewer.';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      onSaved(await updateUser(user.id, { fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim() }));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_in_use') setErrors({ email: err.message });
      else setFormError(err instanceof ApiError ? err.message : 'The changes could not be saved.');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title="Edit user details"
      description="Only account details can be changed here. The change is recorded in the audit log."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="edit-user-form" loading={busy}>
            Save changes
          </Button>
        </>
      }>
      <form id="edit-user-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {formError ? (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
            {formError}
          </p>
        ) : null}
        <Field label="Full name" required error={errors.fullName}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} value={form.fullName} onChange={set('fullName')} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoComplete="off" />
          )}
        </Field>
        <Field label="Email" required error={errors.email} hint="If you change it, the user signs in with the new address.">
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" value={form.email} onChange={set('email')} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoComplete="off" />
          )}
        </Field>
        <Field label="Phone" error={errors.phone}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="tel" value={form.phone} onChange={set('phone')} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoComplete="off" />
          )}
        </Field>
      </form>
    </Modal>
  );
}

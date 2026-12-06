import { useCallback, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { Ban, Pencil, RotateCcw, ShieldCheck, Trash2, UserX } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { AccountStatusBadge, Avatar, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { getUser } from '@/features/users/api';
import { SubscriptionPanel } from '@/features/subscriptions/subscription-panel';
import { CaregiverConnectionsCard } from '@/features/users/caregiver-connections';
import { useUserActions } from '@/features/users/use-user-actions';
import { useApiResource } from '@/hooks/use-api-resource';
import { ApiError } from '@/services/api';
import { formatDate, formatDateTime } from '@/utils/format';
import { usePlansMode } from '@/features/plans/plans-mode';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 border-b border-line py-3 last:border-b-0">
      <dt className="text-sm text-ink-secondary">{label}</dt>
      <dd className="min-w-0 text-sm font-semibold break-words text-ink">{children}</dd>
    </div>
  );
}

/**
 * One account: account information and actions (Module 6), caregiver
 * connections (Module 7), subscription and payments (Module 9). Never
 * shows medical information: the backend doesn't send any.
 */
export function UserDetailsPage() {
  const { id = '' } = useParams();
  const load = useCallback((signal: AbortSignal) => getUser(id, signal), [id]);
  const { state, reload } = useApiResource(load);
  const actions = useUserActions(() => reload(true));
  const { plansEnabled } = usePlansMode();
  const crumbs = [
    { label: 'Home', to: '/' },
    { label: 'User management' },
    { label: 'All users', to: '/users' },
  ];

  if (state.status === 'loading') {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="User details" crumbs={crumbs} />
        <Card>
          <LoadingState label="Loading this account…" />
        </Card>
      </div>
    );
  }
  if (state.status === 'error') {
    const missing = state.error instanceof ApiError && state.error.status === 404;
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="User details" crumbs={crumbs} />
        <Card>
          {missing ? (
            <EmptyState title="User not found" message="This account doesn’t exist. It may have been removed, or the address is wrong." icon={<UserX />} />
          ) : (
            <ErrorState title="This account couldn’t load" message={state.error.message} onRetry={() => reload()} />
          )}
        </Card>
      </div>
    );
  }

  const user = state.data;
  const deleted = user.status === 'deleted';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={user.fullName}
        description={user.email}
        crumbs={crumbs}
        actions={
          deleted ? null : (
            <>
              <Button variant="secondary" icon={<Pencil />} onClick={() => actions.open({ kind: 'edit', user })}>
                Edit
              </Button>
              {user.status === 'active' ? (
                <Button variant="secondary" icon={<Ban />} onClick={() => actions.open({ kind: 'deactivate', user })}>
                  Deactivate
                </Button>
              ) : (
                <Button variant="secondary" icon={<RotateCcw />} onClick={() => actions.open({ kind: 'reactivate', user })}>
                  Reactivate
                </Button>
              )}
              {actions.canDelete ? (
                <Button variant="danger" icon={<Trash2 />} onClick={() => actions.open({ kind: 'delete', user })}>
                  Delete
                </Button>
              ) : null}
            </>
          )
        }
      />

      {deleted ? (
        <p role="status" className="rounded-card bg-surface-sunken px-4 py-3 text-sm text-ink-secondary ring-1 ring-line">
          This account was deleted on <strong className="text-ink">{formatDateTime(user.deletedAt)}</strong>. It can no longer be used or changed.
        </p>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Account information" />
          <CardBody className="pt-2">
            <div className="mb-2 flex items-center gap-3">
              <Avatar name={user.fullName} size="lg" />
              <AccountStatusBadge status={user.status} />
            </div>
            <dl>
              <Row label="Full name">{user.fullName}</Row>
              <Row label="Email">{user.email}</Row>
              <Row label="Phone">{user.phone || <span className="font-normal text-ink-muted">Not given</span>}</Row>
              <Row label="User ID">
                <span className="font-mono text-xs">{user.id}</span>
              </Row>
              <Row label="Registered">{formatDateTime(user.registeredAt)}</Row>
              <Row label="Last sign-in">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : <span className="font-normal text-ink-muted">Never</span>}</Row>
              <Row label="Status changed">{user.statusChangedAt ? formatDateTime(user.statusChangedAt) : <span className="font-normal text-ink-muted">Never</span>}</Row>
            </dl>
          </CardBody>
        </Card>

        {plansEnabled ? <SubscriptionPanel key={user.status} user={user} onChanged={() => reload(true)} /> : null}
      </div>

      <p className="flex items-start gap-2 px-1 text-xs text-ink-secondary">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald" />
        Medicines, prescriptions, schedules and health details are private to the user and are never shown here.
      </p>

      {/* Remounts when the account status changes: a delete closes connections. */}
      <CaregiverConnectionsCard key={user.status} userId={user.id} accountStatus={user.status} />

      {actions.dialogs}
    </div>
  );
}

import { useCallback } from 'react';
import { Link } from 'react-router';
import { Clock, HeartHandshake, History, Info, LogOut, UserMinus, XCircle } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState } from '@/components/feedback';
import { AccountStatusBadge, Avatar, Badge, Card, CardHeader, type AccountStatus } from '@/components/ui';
import { useApiResource } from '@/hooks/use-api-resource';
import { formatDate, formatDateTime } from '@/utils/format';

import { getUserConnections, type Connection, type ConnectionEventType, type ConnectionStatus } from './api';

/** Status words, written from the admin's point of view. Never colour alone. */
function ConnectionStatusBadge({ status }: { status: ConnectionStatus }) {
  switch (status) {
    case 'active':
      return <Badge tone="success">Connected</Badge>;
    case 'pending':
      return <Badge tone="info" icon={<Clock />}>Invitation pending</Badge>;
    case 'declined':
      return <Badge tone="neutral" icon={<XCircle />}>Declined</Badge>;
    case 'revoked':
      return <Badge tone="neutral" icon={<UserMinus />}>Access removed</Badge>;
    case 'left':
      return <Badge tone="neutral" icon={<LogOut />}>Caregiver left</Badge>;
    case 'cancelled':
      return <Badge tone="neutral" icon={<XCircle />}>Invitation cancelled</Badge>;
    case 'expired':
      return <Badge tone="neutral" icon={<Clock />}>Invitation expired</Badge>;
  }
}

const EVENT_LABELS: Record<ConnectionEventType, string> = {
  invited: 'Invitation sent',
  accepted: 'Invitation accepted',
  declined: 'Invitation declined',
  permissions_changed: 'Sharing settings changed by the patient',
  revoked: 'Access removed',
  // The app records an invitation that lapses as cancelled.
  cancelled: 'Invitation cancelled or expired',
  left: 'Caregiver left',
};

const CURRENT: ConnectionStatus[] = ['active', 'pending'];

/** The key date for a connection, in words. */
function when(c: Connection): string {
  if (c.status === 'active') return `Connected ${formatDate(c.acceptedAt ?? c.invitedAt)}`;
  if (c.status === 'pending') return `Invited ${formatDate(c.invitedAt)} · expires ${formatDate(c.inviteExpiresAt)}`;
  const started = c.acceptedAt ? `Connected ${formatDate(c.acceptedAt)}` : `Invited ${formatDate(c.invitedAt)}`;
  return c.endedAt ? `${started} · ended ${formatDate(c.endedAt)}` : started;
}

function ConnectionRow({ c, role }: { c: Connection; role: 'caregiver' | 'patient' }) {
  const otherStatus: AccountStatus | null = c.person.accountStatus;
  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-start gap-3">
        <Avatar name={c.person.name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink">
            {c.person.userId ? (
              <Link to={`/users/${c.person.userId}`} className="focus-ring rounded hover:text-primary hover:underline">
                {c.person.name}
              </Link>
            ) : (
              <span>{c.person.name}</span>
            )}
            {c.relationship ? <span className="font-normal text-ink-secondary">({c.relationship})</span> : null}
            {otherStatus && otherStatus !== 'active' ? <AccountStatusBadge status={otherStatus} /> : null}
          </p>
          <p className="truncate text-xs text-ink-secondary">
            {c.person.email || null}
            {role === 'caregiver' && !c.person.userId ? <span className="text-ink-muted"> · no Carevia account with this email</span> : null}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">{when(c)}</p>
        </div>
        <ConnectionStatusBadge status={c.status} />
      </div>
      {c.history.length ? (
        <details className="group ml-11 text-xs">
          <summary className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded font-semibold text-primary select-none">
            <History aria-hidden="true" className="size-3.5" />
            History ({c.history.length})
          </summary>
          <ol className="mt-2 flex flex-col gap-1 border-l border-line pl-3">
            {c.history.map((e, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-3 text-ink-secondary">
                <span className="text-ink">{EVENT_LABELS[e.type] ?? e.type}</span>
                <time dateTime={e.at}>{formatDateTime(e.at)}</time>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </li>
  );
}

function ConnectionList({ title, items, role, emptyText }: { title: string; items: Connection[]; role: 'caregiver' | 'patient'; emptyText: string }) {
  const current = items.filter((c) => CURRENT.includes(c.status));
  const past = items.filter((c) => !CURRENT.includes(c.status));
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className="text-xs font-bold tracking-wide text-ink-secondary uppercase">
        {title} <span className="font-semibold text-ink-muted">({current.length})</span>
      </h3>
      {current.length ? (
        <ul className="mt-1">
          {current.map((c) => (
            <ConnectionRow key={c.id} c={c} role={role} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 py-2 text-sm text-ink-muted">{emptyText}</p>
      )}
      {past.length ? (
        <details className="mt-1">
          <summary className="focus-ring cursor-pointer rounded py-1 text-sm font-semibold text-primary select-none">
            Past connections and invitations ({past.length})
          </summary>
          <ul className="mt-1">
            {past.map((c) => (
              <ConnectionRow key={c.id} c={c} role={role} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/**
 * Module 7: who looks after this user, and whom this user looks after.
 * Account-level facts only (names, status, dates, relationship). What the
 * caregivers can see, and anything they did, stays private.
 */
export function CaregiverConnectionsCard({ userId, accountStatus }: { userId: string; accountStatus: AccountStatus }) {
  const load = useCallback((signal: AbortSignal) => getUserConnections(userId, signal), [userId]);
  const { state, reload } = useApiResource(load);

  const data = state.status === 'ready' ? state.data : null;
  const activeCaregivers = data?.caregivers.filter((c) => c.status === 'active').length ?? 0;

  return (
    <Card>
      <CardHeader title="Caregiver connections" description="Linked caregivers, and people this user looks after." />
      {state.status === 'loading' ? (
        <LoadingState label="Loading caregiver connections…" />
      ) : state.status === 'error' ? (
        <ErrorState title="Connections couldn’t load" message={state.error.message} onRetry={() => reload()} />
      ) : data && data.caregivers.length === 0 && data.caringFor.length === 0 ? (
        <EmptyState title="No caregiver connections" message="This user hasn’t invited a caregiver, and doesn’t look after anyone." icon={<HeartHandshake />} />
      ) : data ? (
        <div className="flex flex-col gap-4 p-5 pt-3">
          {accountStatus === 'deactivated' && activeCaregivers > 0 ? (
            <p role="note" className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2 text-xs text-warning ring-1 ring-warning/20">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              This account is deactivated, but its connected caregivers can still see what the user chose to share with them.
            </p>
          ) : null}
          <div className="grid gap-6 xl:grid-cols-2">
            <ConnectionList title="Caregivers of this user" items={data.caregivers} role="caregiver" emptyText="No current caregivers." />
            <ConnectionList title="Looks after" items={data.caringFor} role="patient" emptyText="Doesn’t look after anyone at the moment." />
          </div>
        </div>
      ) : null}
    </Card>
  );
}

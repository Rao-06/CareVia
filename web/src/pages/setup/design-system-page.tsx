import { useMemo, useState, type ReactNode } from 'react';
import { Crown, Download, HeartHandshake, Plus, Search, Trash2, UserCheck, Users, Wallet } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState, useToast } from '@/components/feedback';
import { DataTable, Pagination, type Column, type SortState } from '@/components/tables';
import {
  AccountStatusBadge,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  Modal,
  PlanBadge,
  Select,
  StatCard,
  SubscriptionStatusBadge,
  type AccountStatus,
  type PlanName,
} from '@/components/ui';
import { CHART_SERIES } from '@/config/chart-theme';
import { DATE_RANGE_PRESETS, formatRangeLabel, resolvePreset, type DateRangePreset } from '@/utils/date-range';
import { formatDate } from '@/utils/format';

/**
 * DEVELOPMENT-ONLY component gallery for reviewing the design system
 * (Module 2). Only registered by the router in development builds.
 * Every value on this page is an invented placeholder to show the
 * components, labelled as such; none of it is Carevia data.
 */

interface SampleRow {
  id: string;
  name: string;
  email: string;
  registered: string;
  plan: PlanName;
  status: AccountStatus;
}

const SAMPLE_ROWS: SampleRow[] = [
  ['Sample User A', 'a@example.com', '2026-11-02', 'premium', 'active'],
  ['Sample User B', 'b@example.com', '2026-10-18', 'basic', 'active'],
  ['Sample User C', 'c@example.com', '2026-09-30', 'basic', 'deactivated'],
  ['Sample User D', 'd@example.com', '2026-08-14', 'premium', 'active'],
  ['Sample User E', 'e@example.com', '2026-07-01', 'basic', 'deleted'],
  ['Sample User F', 'f@example.com', '2026-06-22', 'basic', 'active'],
  ['Sample User G', 'g@example.com', '2026-05-09', 'premium', 'deactivated'],
].map(([name, email, registered, plan, status], i) => ({
  id: `sample-${i + 1}`,
  name: name!,
  email: email!,
  registered: registered!,
  plan: plan as PlanName,
  status: status as AccountStatus,
}));

type SampleKey = 'name' | 'registered' | 'plan' | 'status';

const COLUMNS: Column<SampleRow, SampleKey>[] = [
  {
    key: 'name',
    header: 'User',
    sortable: true,
    cell: (r) => (
      <span className="flex items-center gap-3">
        <Avatar name={r.name} size="sm" />
        <span className="min-w-0">
          <span className="block font-semibold">{r.name}</span>
          <span className="block text-xs text-ink-secondary">{r.email}</span>
        </span>
      </span>
    ),
  },
  { key: 'registered', header: 'Registered', sortable: true, cell: (r) => formatDate(r.registered) },
  { key: 'plan', header: 'Plan', sortable: true, cell: (r) => <PlanBadge plan={r.plan} /> },
  { key: 'status', header: 'Account', sortable: true, cell: (r) => <AccountStatusBadge status={r.status} /> },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

export function DesignSystemPage() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sort, setSort] = useState<SortState<SampleKey>>({ key: 'registered', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [preset, setPreset] = useState<DateRangePreset>('last30');
  const [tableState, setTableState] = useState<'data' | 'loading' | 'empty'>('data');

  const sorted = useMemo(() => {
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...SAMPLE_ROWS].sort((a, b) => a[sort.key].localeCompare(b[sort.key]) * dir);
  }, [sort]);
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const range = resolvePreset(preset);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header>
        <p className="text-sm font-semibold text-emerald">Development only</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-primary-deep">Carevia Admin design system</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Component gallery for review. All names and numbers below are placeholders to show the components, not Carevia data.
        </p>
      </header>

      <Section title="Colours">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            ['Primary', 'bg-primary'],
            ['Deep green', 'bg-primary-deep'],
            ['Emerald', 'bg-emerald'],
            ['Mint', 'bg-mint'],
            ['Pale aqua', 'bg-aqua'],
            ['Main text', 'bg-ink'],
            ['Secondary text', 'bg-ink-muted'],
          ].map(([name, cls]) => (
            <div key={name}>
              <div className={`h-14 rounded-xl ring-1 ring-line ${cls}`} />
              <p className="mt-1.5 text-xs font-semibold">{name}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 mb-2 text-sm font-semibold">Chart series (fixed order, colour-blind validated)</p>
        <div className="flex flex-wrap gap-2">
          {CHART_SERIES.map((c, i) => (
            <span key={c} className="flex items-center gap-2 rounded-full bg-surface-sunken py-1 pr-3 pl-1 text-xs font-semibold ring-1 ring-line">
              <span className="size-5 rounded-full" style={{ background: c }} />
              Series {i + 1}
            </span>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <p className="text-3xl font-extrabold tracking-tight">Display 30 · ExtraBold</p>
        <p className="mt-2 text-2xl font-bold">Page title 24 · Bold</p>
        <p className="mt-2 text-base font-bold">Card heading 16 · Bold</p>
        <p className="mt-2 text-sm">Body 14 · Regular. Dense admin screens use 14px body text.</p>
        <p className="mt-1 text-sm text-ink-secondary">Secondary 14 · ink-secondary (5.4:1 on mint)</p>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={<Plus />}>Add user</Button>
          <Button variant="secondary" icon={<Download />}>
            Export CSV
          </Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger" icon={<Trash2 />}>
            Delete
          </Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <IconButton label="Search" icon={<Search />} />
          <IconButton label="Delete" variant="secondary" icon={<Trash2 />} />
        </div>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          <PlanBadge plan="basic" />
          <PlanBadge plan="premium" />
          <AccountStatusBadge status="active" />
          <AccountStatusBadge status="deactivated" />
          <AccountStatusBadge status="deleted" />
          <SubscriptionStatusBadge status="active" />
          <SubscriptionStatusBadge status="expired" />
          <SubscriptionStatusBadge status="cancelled" />
          <SubscriptionStatusBadge status="none" />
          <Badge tone="info">Pending invite</Badge>
        </div>
      </Section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered users" value={1284} icon={<Users />} change={{ ratio: 0.124 }} caption="vs previous 30 days (placeholder)" />
        <StatCard label="Deactivated users" value={37} icon={<UserCheck />} change={{ ratio: 0.08, upIsGood: false }} caption="placeholder" />
        <StatCard label="Total revenue" value={null} icon={<Wallet />} unavailableReason="No verified payment records yet." />
        <StatCard label="Caregiver connections" value={null} loading icon={<HeartHandshake />} />
        <StatCard label="Premium subscriptions" value={212} icon={<Crown />} demo caption="How demo figures are marked" />
      </div>

      <Section title="Form fields">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Search users" hideLabel>
            {({ id }) => <Input id={id} placeholder="Search by name or email" leadingIcon={<Search />} />}
          </Field>
          <Field label="Full name" required hint="As the user wants it shown.">
            {({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} defaultValue="Sample User" />}
          </Field>
          <Field label="Email" required error="Enter a valid email address.">
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} defaultValue="not-an-email" />}
          </Field>
          <Field label="Date range">
            {({ id }) => (
              <Select id={id} value={preset} onChange={(e) => setPreset(e.target.value as DateRangePreset)}>
                {DATE_RANGE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="flex items-end pb-3 text-sm text-ink-secondary">{range ? formatRangeLabel(range) : 'Pick a start and end date'}</div>
          <div className="flex items-end pb-3">
            <Checkbox label="Only Premium users" />
          </div>
        </div>
      </Section>

      <Card>
        <CardHeader
          title="Data table"
          description="Sortable columns, pagination, loading and empty states (placeholder rows)."
          action={
            <Select aria-label="Table state" value={tableState} onChange={(e) => setTableState(e.target.value as typeof tableState)} className="h-9 w-36">
              <option value="data">With data</option>
              <option value="loading">Loading</option>
              <option value="empty">Empty</option>
            </Select>
          }
        />
        <div className="mt-4">
          <DataTable
            caption="Sample users"
            columns={COLUMNS}
            rows={tableState === 'data' ? pageRows : []}
            getRowId={(r) => r.id}
            sort={sort}
            onSortChange={(s) => {
              setSort(s);
              setPage(1);
            }}
            loading={tableState === 'loading'}
            empty={<EmptyState title="No users match these filters" message="Try a different search or clear the filters." />}
            onRowClick={(r) => toast.show(`Would open ${r.name}`, 'info')}
          />
          <Pagination
            page={page}
            pageSize={pageSize}
            total={tableState === 'data' ? SAMPLE_ROWS.length : 0}
            onPageChange={setPage}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
          />
        </div>
      </Card>

      <Section title="Dialogs and toasts">
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setModalOpen(true)}>
            Open modal
          </Button>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            Delete account…
          </Button>
          <Button variant="secondary" onClick={() => toast.show('User details saved.')}>
            Success toast
          </Button>
          <Button variant="secondary" onClick={() => toast.show('The account could not be deactivated.', 'error')}>
            Error toast
          </Button>
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <LoadingState label="Loading users…" />
        </Card>
        <Card>
          <ErrorState message="The Carevia server could not be reached." onRetry={() => toast.show('Retrying…', 'info')} />
        </Card>
        <Card>
          <EmptyState title="No caregivers linked" message="This user has not connected any caregivers." icon={<HeartHandshake />} />
        </Card>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Edit user"
        description="Changes are saved to the user's account and recorded in the audit log."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setModalOpen(false)}>Save changes</Button>
          </>
        }>
        <Field label="Full name">{({ id }) => <Input id={id} defaultValue="Sample User A" />}</Field>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={async () => {
          await new Promise((r) => setTimeout(r, 800));
          setConfirmOpen(false);
          toast.show('Preview only: nothing was deleted.', 'info');
        }}
        title="Delete this account?"
        message={
          <>
            <strong className="text-ink">Sample User A</strong> will no longer be able to sign in, and their personal details will be removed. Audit records are kept.
          </>
        }
        confirmLabel="Delete account"
        requireText="a@example.com"
      />
    </main>
  );
}

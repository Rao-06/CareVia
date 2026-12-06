import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCircle2, CircleAlert, KeyRound, Layers, LogOut, MonitorSmartphone, Save, Server, ShieldCheck, SlidersHorizontal, UserRound } from 'lucide-react';

import { ErrorState, LoadingState, useToast } from '@/components/feedback';
import { PageHeader } from '@/components/header/page-header';
import { PAGE_SIZES } from '@/components/tables';
import { Avatar, Badge, Button, buttonClass, Card, CardBody, CardHeader, ConfirmDialog, Field, Input, PlanBadge, Select } from '@/components/ui';
import { getPlans, periodLabel } from '@/features/plans/api';
import { useAdminSession, useCurrentAdmin } from '@/features/auth/admin-session';
import { DEFAULT_PAGE_SIZE, PREFERENCE_KEYS, RANGE_CHOICES } from '@/features/preferences/preferences';
import { changePassword, describeDevice, getSessions, getSystemInfo, revokeOtherSessions, updateProfile, type SystemInfo } from '@/features/settings/api';
import { useApiResource } from '@/hooks/use-api-resource';
import { usePageMeta } from '@/hooks/use-page-meta';
import { useStoredState } from '@/hooks/use-stored-state';
import { ApiError, MIN_ADMIN_PASSWORD, ROLE_LABELS } from '@/services/api';
import { cn } from '@/utils/cn';
import { formatDateTime, formatMoney, formatRelative } from '@/utils/format';

const MIN_PASSWORD = MIN_ADMIN_PASSWORD;
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

/**
 * Settings (Module 14): your profile and password, where you are signed in,
 * dashboard preferences for this browser, system information and plan
 * configuration. Nothing here shows a secret: the backend never sends one.
 */
const SECTIONS = [
  { id: 'profile', label: 'Profile', hint: 'Your name and role', icon: UserRound },
  { id: 'security', label: 'Account & security', hint: 'Password and sessions', icon: ShieldCheck },
  { id: 'preferences', label: 'Dashboard preferences', hint: 'Date range, table rows', icon: SlidersHorizontal },
  { id: 'system', label: 'System information', hint: 'Server and database', icon: Server },
  { id: 'plans', label: 'Plans', hint: 'Pricing and benefits', icon: Layers },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

/**
 * One section at a time, chosen with ?section= so it can be linked to and the
 * browser's back button works. A side list on large screens, tabs that scroll
 * sideways on small ones.
 */
export function SettingsPage() {
  const meta = usePageMeta();
  const admin = useCurrentAdmin();
  const [params, setParams] = useSearchParams();
  const requested = params.get('section');
  const active: SectionId = SECTIONS.some((s) => s.id === requested) ? (requested as SectionId) : 'profile';
  const current = SECTIONS.find((s) => s.id === active)!;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader {...meta} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20">
          <div className="mb-3 hidden items-center gap-3 rounded-card bg-gradient-to-br from-primary-deep to-primary p-4 text-white shadow-card lg:flex">
            <Avatar name={admin.fullName} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{admin.fullName}</p>
              <p className="truncate text-xs text-white/70">{ROLE_LABELS[admin.role]}</p>
            </div>
          </div>
          <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:rounded-card lg:bg-surface lg:p-2 lg:shadow-card lg:ring-1 lg:ring-line">
            {SECTIONS.map((s) => {
              const on = s.id === active;
              return (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={on ? 'page' : undefined}
                    onClick={() => setParams(s.id === 'profile' ? {} : { section: s.id })}
                    className={cn(
                      'focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm whitespace-nowrap transition-colors',
                      on ? 'bg-mint font-bold text-primary-deep ring-1 ring-emerald/25' : 'bg-surface font-semibold text-ink-secondary ring-1 ring-line hover:bg-surface-sunken hover:text-ink lg:bg-transparent lg:ring-0',
                    )}>
                    <s.icon aria-hidden="true" className={cn('size-4 shrink-0', on ? 'text-emerald' : 'text-ink-muted')} />
                    <span className="min-w-0">
                      <span className="block">{s.label}</span>
                      <span className="hidden text-xs font-medium text-ink-muted lg:block">{s.hint}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-6" aria-label={current.label} role="region">
          {active === 'profile' ? <ProfileCard /> : null}
          {active === 'security' ? (
            <>
              <PasswordCard />
              <SessionsCard />
            </>
          ) : null}
          {active === 'preferences' ? <PreferencesCard /> : null}
          {active === 'system' ? <SystemCard /> : null}
          {active === 'plans' ? <PlanConfigCard /> : null}
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-xl bg-mint text-emerald [&_svg]:size-4">
        {icon}
      </span>
      {children}
    </span>
  );
}

/* ---------- Profile ---------- */

function ProfileCard() {
  const admin = useCurrentAdmin();
  const { updateAdmin } = useAdminSession();
  const toast = useToast();
  const [name, setName] = useState(admin.fullName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const changed = trimmed !== admin.fullName;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (trimmed.length < 2) return setError('Enter at least 2 characters.');
    setBusy(true);
    setError(null);
    try {
      const r = await updateProfile(trimmed);
      updateAdmin({ fullName: r.admin.fullName });
      setName(r.admin.fullName);
      toast.show('Your name was updated.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title={<SectionTitle icon={<UserRound />}>Your profile</SectionTitle>} description="How your name appears across the dashboard." />
      <CardBody className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Avatar name={admin.fullName} size="lg" />
          <dl className="min-w-0 text-sm">
            <dt className="sr-only">Email</dt>
            <dd className="truncate font-semibold text-ink">{admin.email}</dd>
            <dt className="sr-only">Role</dt>
            <dd className="mt-1.5">
              <Badge tone="info" icon={null}>
                {ROLE_LABELS[admin.role]}
              </Badge>
            </dd>
            <dt className="mt-2 text-xs text-ink-secondary">Previous sign-in</dt>
            <dd className="text-sm font-semibold text-ink">{admin.lastLoginAt ? formatDateTime(admin.lastLoginAt) : 'None'}</dd>
          </dl>
        </div>
        <form onSubmit={save} className="flex max-w-xl flex-col gap-3" noValidate>
          <Field label="Full name" error={error ?? undefined}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={name}
                maxLength={120}
                autoComplete="name"
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
            )}
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-secondary">Your email and role can’t be changed here.</p>
            <Button type="submit" size="sm" icon={<Save />} loading={busy} disabled={!changed}>
              Save name
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ---------- Password ---------- */

function PasswordCard() {
  const admin = useCurrentAdmin();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!current) found.current = 'Enter your current password.';
    if (next.length < MIN_PASSWORD) found.next = `Use at least ${MIN_PASSWORD} characters.`;
    else if (next === current) found.next = 'Choose a password different from your current one.';
    else if (next.trim().toLowerCase() === admin.email.toLowerCase()) found.next = 'Your password can’t be your email address.';
    if (!found.next && confirm !== next) found.confirm = 'The two new passwords don’t match.';
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const r = await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      toast.show(
        r.otherSessionsEnded
          ? `Password changed. You were signed out on ${r.otherSessionsEnded} other device${r.otherSessionsEnded === 1 ? '' : 's'}.`
          : 'Password changed.',
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'wrong_password') setErrors({ current: err.message });
      else if (err instanceof ApiError && (err.code === 'same_password' || err.code === 'weak_password')) setErrors({ next: err.message });
      else setErrors({ form: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, key: 'current' | 'next' | 'confirm', autoComplete: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          type="password"
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={value}
          maxLength={200}
          autoComplete={autoComplete}
          onChange={(e) => {
            set(e.target.value);
            setErrors((x) => ({ ...x, [key]: undefined, form: undefined }));
          }}
        />
      )}
    </Field>
  );

  return (
    <Card>
      <CardHeader title={<SectionTitle icon={<KeyRound />}>Change password</SectionTitle>} description="Changing it signs you out on every other device." />
      <CardBody>
        <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" noValidate>
          {field('Current password', current, setCurrent, 'current', 'current-password')}
          {field('New password', next, setNext, 'next', 'new-password', `At least ${MIN_PASSWORD} characters. A short sentence is easy to remember and hard to guess.`)}
          {field('Repeat the new password', confirm, setConfirm, 'confirm', 'new-password')}
          {errors.form ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {errors.form}
            </p>
          ) : null}
          <div>
            <Button type="submit" size="sm" icon={<KeyRound />} loading={busy}>
              Change password
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ---------- Sessions ---------- */

function SessionsCard() {
  const toast = useToast();
  const { state, reload } = useApiResource(useCallback((signal: AbortSignal) => getSessions(signal), []));
  const [confirming, setConfirming] = useState(false);
  const others = state.status === 'ready' ? state.data.sessions.filter((s) => !s.current).length : 0;

  return (
    <Card>
      <CardHeader
        title={<SectionTitle icon={<MonitorSmartphone />}>Where you’re signed in</SectionTitle>}
        description="Active dashboard sessions for your account."
        action={
          others ? (
            <Button size="sm" variant="secondary" icon={<LogOut />} onClick={() => setConfirming(true)}>
              Sign out other sessions
            </Button>
          ) : null
        }
      />
      <CardBody className="pt-3">
        {state.status === 'loading' ? <LoadingState label="Loading your sessions…" /> : null}
        {state.status === 'error' ? <ErrorState title="Sessions couldn’t load" message={state.error.message} onRetry={() => reload()} /> : null}
        {state.status === 'ready' ? (
          <>
            <ul className="flex flex-col divide-y divide-line" aria-label="Active sessions">
              {state.data.sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{describeDevice(s.userAgent)}</p>
                    <p className="text-xs text-ink-secondary">
                      Signed in {formatDateTime(s.signedInAt)} · active {formatRelative(s.lastActiveAt)}
                    </p>
                  </div>
                  {s.current ? <Badge tone="success">This device</Badge> : null}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-secondary">
              Password last changed {state.data.passwordChangedAt ? formatDateTime(state.data.passwordChangedAt) : 'never'}. If you see a session you don’t recognise, sign
              out the other sessions and change your password.
            </p>
          </>
        ) : null}
      </CardBody>
      <ConfirmDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        title="Sign out your other sessions?"
        message={`Every other browser signed in to your account (${others}) is signed out straight away. This one stays signed in.`}
        confirmLabel="Sign out others"
        tone="primary"
        onConfirm={async () => {
          const r = await revokeOtherSessions();
          setConfirming(false);
          toast.show(`Signed out ${r.sessionsEnded} other session${r.sessionsEnded === 1 ? '' : 's'}.`);
          reload(true);
        }}
      />
    </Card>
  );
}

/* ---------- Preferences ---------- */

function PreferencesCard() {
  const toast = useToast();
  const [range, setRange] = useStoredState<string>(PREFERENCE_KEYS.range, '');
  const [pageSize, setPageSize] = useStoredState<number>(PREFERENCE_KEYS.pageSize, DEFAULT_PAGE_SIZE);
  const saved = () => toast.show('Preference saved for this browser.');

  return (
    <Card>
      <CardHeader title={<SectionTitle icon={<SlidersHorizontal />}>Dashboard preferences</SectionTitle>} description="Saved in this browser only. They apply the next time you open a page." />
      <CardBody className="flex flex-col gap-4">
        <Field label="Default date range" hint="What pages with a date filter show first.">
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={range}
              onChange={(e) => {
                setRange(e.target.value);
                saved();
              }}>
              <option value="">Each page’s own default (last 30 days)</option>
              {RANGE_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Rows per page" hint="How many rows tables show at first.">
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                saved();
              }}>
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            disabled={range === '' && pageSize === DEFAULT_PAGE_SIZE}
            onClick={() => {
              setRange('');
              setPageSize(DEFAULT_PAGE_SIZE);
              toast.show('Preferences reset.');
            }}>
            Reset to defaults
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

/* ---------- System information ---------- */

function YesNo({ ok, yes, no, warn = false }: { ok: boolean; yes: string; no: string; warn?: boolean }) {
  // Some of these are short sentences: let them wrap on a phone.
  return ok ? (
    <Badge tone="success" className="rounded-lg! whitespace-normal!">
      {yes}
    </Badge>
  ) : (
    <Badge tone={warn ? 'warning' : 'neutral'} icon={warn ? <CircleAlert /> : null} className="rounded-lg! whitespace-normal!">
      {no}
    </Badge>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-3 border-b border-line py-2.5 last:border-b-0">
      <dt className="text-sm text-ink-secondary">{label}</dt>
      <dd className="min-w-0 text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}

function SystemCard() {
  const { state, reload } = useApiResource(useCallback((signal: AbortSignal) => getSystemInfo(signal), []));
  return (
    <Card>
      <CardHeader
        title={<SectionTitle icon={<Server />}>System information</SectionTitle>}
        description="How the Carevia server is set up. Passwords, keys and addresses are never shown."
        action={
          state.status === 'ready' ? (
            <Button size="sm" variant="ghost" onClick={() => reload(true)}>
              Check again
            </Button>
          ) : null
        }
      />
      <CardBody className="pt-3">
        {state.status === 'loading' ? <LoadingState label="Checking the Carevia server…" /> : null}
        {state.status === 'error' ? <ErrorState title="Backend not connected" message={state.error.message} onRetry={() => reload()} /> : null}
        {state.status === 'ready' ? <SystemDetails info={state.data} /> : null}
      </CardBody>
    </Card>
  );
}

function SystemDetails({ info }: { info: SystemInfo }) {
  const { server, database, security, features, administrators } = info;
  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
      <section aria-label="Server">
        <h3 className="mb-1 text-xs font-bold tracking-wide text-ink-secondary uppercase">Server</h3>
        <dl>
          <InfoRow label="Backend">
            <YesNo ok={database.connected} yes="Connected" no="Database unreachable" warn />
          </InfoRow>
          <InfoRow label="Backend version">{server.version}</InfoRow>
          <InfoRow label="Mode">{server.environment === 'production' ? 'Production' : 'Development'}</InfoRow>
          <InfoRow label="Dashboard build">{import.meta.env.MODE === 'production' ? 'Production build' : 'Development build'}</InfoRow>
          <InfoRow label="Running since">{formatDateTime(server.startedAt)}</InfoRow>
          <InfoRow label="Server time zone">{server.timeZone}</InfoRow>
          <InfoRow label="Database response">{database.latencyMs} ms</InfoRow>
          {administrators ? (
            <InfoRow label="Administrators">
              {administrators.active} active ({administrators.superAdministrators} super)
            </InfoRow>
          ) : null}
        </dl>
      </section>

      <section aria-label="Security">
        <h3 className="mb-1 text-xs font-bold tracking-wide text-ink-secondary uppercase">Security</h3>
        <dl>
          <InfoRow label="Sign-in lasts">
            Up to {security.sessionHours} hours; ends after {security.idleMinutes} minutes without activity
          </InfoRow>
          <InfoRow label="HTTPS-only cookie">
            <YesNo ok={security.secureCookie} yes="On" no={server.environment === 'production' ? 'Off: turn on for production' : 'Off (fine for local use)'} warn={server.environment === 'production'} />
          </InfoRow>
          <InfoRow label="Reverse proxy">{security.trustProxy}</InfoRow>
          <InfoRow label="Sign-in limit">{security.signInLimit}</InfoRow>
          <InfoRow label="Minimum password">{security.minPasswordLength} characters</InfoRow>
        </dl>
      </section>

      <section aria-label="Database set-up">
        <h3 className="mb-1 text-xs font-bold tracking-wide text-ink-secondary uppercase">Database set-up</h3>
        <ul className="flex flex-col gap-2">
          {database.schema.map((s) => (
            <li key={s.file} className="flex items-start gap-2 text-sm">
              {s.applied ? (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              )}
              <span>
                <span className="font-mono text-xs font-semibold text-ink">{s.file}</span>
                <span className="text-ink-secondary"> · {s.label}</span>
                <span className="sr-only">{s.applied ? ': done' : ': not run yet'}</span>
              </span>
            </li>
          ))}
        </ul>
        {!database.upToDate ? (
          <p className="mt-3 text-sm text-warning">Some set-up files haven’t been run. See backend/README.md, “Create the database”.</p>
        ) : null}
      </section>

      <section aria-label="Features">
        <h3 className="mb-1 text-xs font-bold tracking-wide text-ink-secondary uppercase">Features</h3>
        <dl>
          <InfoRow label="Prescription reading (AI)">
            <YesNo
              ok={features.prescriptionReading}
              yes={features.prescriptionReadingProvider === 'gemini' ? 'On (Google Gemini)' : features.prescriptionReadingProvider === 'claude' ? 'On (Claude)' : 'On'}
              no="Off: no API key set"
            />
          </InfoRow>
          <InfoRow label="Payment gateway">
            <YesNo ok={features.paymentGateway} yes="Connected" no="None: admins record checked payments" />
          </InfoRow>
          <InfoRow label="Plan limits">
            <YesNo ok={features.planLimitsEnforced} yes="Enforced by the server" no="Not enforced yet" />
          </InfoRow>
        </dl>
      </section>
    </div>
  );
}

/* ---------- Plan configuration ---------- */

function PlanConfigCard() {
  const admin = useCurrentAdmin();
  const superAdmin = admin.role === 'super_admin';
  const { state, reload } = useApiResource(useCallback((signal: AbortSignal) => getPlans(signal), []));
  return (
    <Card>
      <CardHeader
        title={<SectionTitle icon={<Layers />}>Plan configuration</SectionTitle>}
        description={
          superAdmin
            ? 'Names, descriptions, benefits and the Premium price are edited on the Plans page. Every change is recorded.'
            : 'Only a super administrator can change plans. You can view them.'
        }
        action={
          <Link to="/plans" className={buttonClass('secondary', 'sm')}>
            {superAdmin ? 'Configure plans' : 'View plans'}
          </Link>
        }
      />
      <CardBody className="pt-4">
        {state.status === 'loading' ? <LoadingState label="Loading plans…" /> : null}
        {state.status === 'error' ? <ErrorState title="Plans couldn’t load" message={state.error.message} onRetry={() => reload()} /> : null}
        {state.status === 'ready' ? (
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="Current plans">
            {state.data.plans.map((p) => (
              <li key={p.code} className="flex flex-col gap-1 rounded-control bg-surface-sunken p-4 ring-1 ring-line">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold text-ink">{p.name}</span>
                  <PlanBadge plan={p.tier} />
                </span>
                <span className="text-sm text-ink-secondary">
                  {p.free
                    ? 'Free'
                    : p.priceMinor !== null && p.periodMonths !== null
                      ? `${formatMoney(p.priceMinor, p.currency)} ${periodLabel(p.periodMonths)}`
                      : 'Price not set'}
                  {p.benefits ? ` · ${p.benefits.length} benefit${p.benefits.length === 1 ? '' : 's'}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </CardBody>
      {import.meta.env.DEV ? (
        <p className="border-t border-line px-5 py-3 text-sm">
          <Link to="/design-system" className="focus-ring rounded font-semibold text-primary underline underline-offset-2 hover:text-primary-deep">
            Open the design-system gallery
          </Link>{' '}
          <span className="text-ink-secondary">(development only)</span>
        </p>
      ) : null}
    </Card>
  );
}

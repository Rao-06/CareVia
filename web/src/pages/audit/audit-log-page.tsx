import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  FilterX,
  History,
  Lock,
  LogIn,
  Search,
  ShieldCheck,
  UsersRound,
} from "lucide-react";

import { EmptyState, ErrorState } from "@/components/feedback";
import { DateRangeFilter } from "@/components/filters/date-range-filter";
import { PageHeader } from "@/components/header/page-header";
import {
  DataTable,
  Pagination,
  type Column,
  type SortState,
} from "@/components/tables";
import {
  Badge,
  Button,
  Card,
  Drawer,
  Input,
  Select,
  StatCard,
} from "@/components/ui";
import { useCurrentAdmin } from "@/features/auth/admin-session";
import {
  AUDIT_CATEGORIES,
  describeAction,
  detailLabel,
  detailValue,
  listAuditLog,
  RESULT_LABELS,
  type AuditCategory,
  type AuditEntry,
  type AuditLogQuery,
  type AuditResult,
} from "@/features/audit/api";
import { preferredPageSize } from "@/features/preferences/preferences";
import { useApiResource } from "@/hooks/use-api-resource";
import {
  browserTimeZone,
  useDateRangeParam,
} from "@/hooks/use-date-range-param";
import { usePageMeta } from "@/hooks/use-page-meta";
import { cn } from "@/utils/cn";
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  formatRelative,
} from "@/utils/format";

type ResultFilter = AuditLogQuery["result"] | "";

function ResultBadge({ result }: { result: AuditResult }) {
  if (result === "success")
    return <Badge tone="success">{RESULT_LABELS.success}</Badge>;
  if (result === "denied")
    return <Badge tone="warning">{RESULT_LABELS.denied}</Badge>;
  return <Badge tone="danger">{RESULT_LABELS.failure}</Badge>;
}

function ActionCell({ entry }: { entry: AuditEntry }) {
  const { label, icon: Icon } = describeAction(entry);
  const ok = entry.result === "success";
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4",
          ok ? "bg-mint text-primary" : "bg-danger-soft text-danger",
        )}
      >
        <Icon />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{label}</span>
        <span className="block truncate font-mono text-[11px] text-ink-muted">
          {entry.action}
        </span>
      </span>
    </span>
  );
}

const adminName = (e: AuditEntry) =>
  e.admin?.fullName ?? e.admin?.email ?? "Unknown";

/**
 * The audit log: every important action an administrator took, newest first.
 * Super administrators only (the server checks this on every request).
 * Read-only: the database refuses to change or delete entries.
 */
export function AuditLogPage() {
  const meta = usePageMeta();
  const admin = useCurrentAdmin();
  const { preset, range, setPreset, setCustom } = useDateRangeParam("last30");
  const tz = useMemo(browserTimeZone, []);

  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<AuditCategory | "">("");
  const [result, setResult] = useState<ResultFilter>("");
  const [adminFilter, setAdminFilter] = useState("");
  const [sort, setSort] = useState<SortState<"at">>({
    key: "at",
    direction: "desc",
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(preferredPageSize);
  const [open, setOpen] = useState<AuditEntry | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  useEffect(
    () => setPage(1),
    [
      search,
      category,
      result,
      adminFilter,
      sort.direction,
      pageSize,
      range.from,
      range.to,
    ],
  );

  const superAdmin = admin.role === "super_admin";
  const load = useCallback(
    (signal: AbortSignal) =>
      superAdmin
        ? listAuditLog(
            range,
            tz,
            {
              search: search || undefined,
              category: category || undefined,
              result: result || undefined,
              admin: adminFilter || undefined,
              dir: sort.direction,
              page,
              pageSize,
            },
            signal,
          )
        : new Promise<never>(() => undefined),
    [
      superAdmin,
      range,
      tz,
      search,
      category,
      result,
      adminFilter,
      sort.direction,
      page,
      pageSize,
    ],
  );
  const { state, reload, refreshing } = useApiResource(load);
  const data = state.status === "ready" ? state.data : null;
  const loading = state.status === "loading";
  const filtered = Boolean(search || category || result || adminFilter);

  const clearFilters = () => {
    setText("");
    setSearch("");
    setCategory("");
    setResult("");
    setAdminFilter("");
  };

  if (!superAdmin) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader {...meta} />
        <Card>
          <EmptyState
            icon={<Lock />}
            title="Super administrators only"
            message="The audit log shows every administrator’s actions and sign-in addresses, so only super administrators can open it."
          />
        </Card>
      </div>
    );
  }

  const columns: Column<
    AuditEntry,
    "at" | "admin" | "action" | "target" | "result" | "ip"
  >[] = [
    {
      key: "at",
      header: "When",
      sortable: true,
      className: "whitespace-nowrap w-44",
      cell: (e) => (
        <span title={formatDateTime(e.at)}>
          <span className="block font-semibold">{formatRelative(e.at)}</span>
          <span className="block text-xs text-ink-secondary">
            {formatDateTime(e.at)}
          </span>
        </span>
      ),
    },
    {
      key: "admin",
      header: "Administrator",
      cell: (e) => (
        <span className="block min-w-0 max-w-56">
          <span className="block truncate font-semibold">{adminName(e)}</span>
          {e.admin?.fullName && e.admin.email ? (
            <span className="block truncate text-xs text-ink-secondary">
              {e.admin.email}
            </span>
          ) : null}
          {!e.admin?.id && e.admin?.email ? (
            <span className="block text-xs text-ink-secondary">
              Not an admin account
            </span>
          ) : null}
        </span>
      ),
    },
    { key: "action", header: "Action", cell: (e) => <ActionCell entry={e} /> },
    {
      key: "target",
      header: "Affected",
      className: "hidden lg:table-cell",
      cell: (e) =>
        e.target?.label ? (
          <span className="block max-w-56 min-w-0">
            <span className="block truncate">{e.target.label}</span>
            <span className="block text-xs text-ink-secondary capitalize">
              {e.target.type.replace(/_/g, " ")}
            </span>
          </span>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "result",
      header: "Result",
      cell: (e) => <ResultBadge result={e.result} />,
    },
    {
      key: "ip",
      header: "IP address",
      className: "hidden xl:table-cell font-mono text-xs text-ink-secondary",
      cell: (e) => e.ip ?? "—",
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        {...meta}
        actions={
          <DateRangeFilter
            preset={preset}
            range={range}
            onPreset={setPreset}
            onCustom={setCustom}
          />
        }
      />

      <p className="flex items-start gap-2 rounded-card bg-info-soft px-4 py-3 text-sm text-info ring-1 ring-info/15">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Every important action an administrator takes is recorded here. Entries
        can’t be edited or deleted, even directly in the database, and never
        contain medical information or passwords.
      </p>

      <section
        aria-label="Summary"
        className={cn(
          "grid gap-4 sm:grid-cols-2 xl:grid-cols-4 transition-opacity",
          refreshing && data && "opacity-60",
        )}
      >
        <StatCard
          label="Events"
          icon={<History />}
          loading={loading}
          value={data?.summary.total ?? null}
          caption="Everything recorded in this period"
        />
        <StatCard
          label="Sign-ins"
          icon={<LogIn />}
          loading={loading}
          value={data?.summary.signIns ?? null}
          caption={
            data
              ? data.summary.failedSignIns
                ? `${formatNumber(data.summary.failedSignIns)} failed attempts`
                : "No failed attempts"
              : undefined
          }
        />
        <StatCard
          label="Failed or denied"
          icon={<AlertTriangle />}
          loading={loading}
          value={data?.summary.problems ?? null}
          caption={
            data?.summary.problems
              ? "Worth a look: wrong passwords, codes or refused actions"
              : "Nothing went wrong"
          }
        />
        <StatCard
          label="Active administrators"
          icon={<UsersRound />}
          loading={loading}
          value={data?.summary.admins ?? null}
          caption="Who did something in this period"
        />
      </section>

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <label className="min-w-56 flex-1">
            <span className="sr-only">Search the audit log</span>
            <Input
              type="search"
              leadingIcon={<Search />}
              placeholder="Search admin, affected account, action or IP"
              value={text}
              maxLength={120}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Type
            <Select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as AuditCategory | "")
              }
              className="w-56"
            >
              <option value="">All actions</option>
              {AUDIT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Result
            <Select
              value={result}
              onChange={(e) => setResult(e.target.value as ResultFilter)}
              className="w-44"
            >
              <option value="">All results</option>
              <option value="success">Succeeded</option>
              <option value="problem">Failed or denied</option>
              <option value="failure">Failed only</option>
              <option value="denied">Denied only</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-secondary">
            Administrator
            <Select
              value={adminFilter}
              onChange={(e) => setAdminFilter(e.target.value)}
              className="w-56"
            >
              <option value="">All administrators</option>
              {(data?.admins ?? []).map((a) => (
                <option key={a.email} value={a.email}>
                  {a.fullName ? `${a.fullName} (${a.email})` : a.email}
                </option>
              ))}
            </Select>
          </label>
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              icon={<FilterX />}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        {state.status === "error" ? (
          <ErrorState
            title="The audit log couldn’t load"
            message={state.error.message}
            onRetry={() => reload()}
          />
        ) : (
          <div
            className={
              refreshing && data
                ? "opacity-60 transition-opacity"
                : "transition-opacity"
            }
          >
            <DataTable
              caption="Audit log"
              columns={columns}
              rows={data?.items ?? []}
              getRowId={(e) => e.id}
              loading={loading}
              sort={sort}
              onSortChange={(s) =>
                setSort({ key: "at", direction: s.direction })
              }
              onRowClick={setOpen}
              empty={
                <EmptyState
                  icon={<History />}
                  title="No entries"
                  message={
                    filtered
                      ? "Nothing matches these filters in this period."
                      : "No administrator actions were recorded in this period."
                  }
                />
              }
            />
            {data && data.total > 0 ? (
              <Pagination
                page={page}
                pageSize={pageSize}
                total={data.total}
                disabled={refreshing}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            ) : null}
          </div>
        )}
      </Card>

      <EntryDrawer entry={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** One entry in full: who, what, when, from where, and the stored details. */
function EntryDrawer({
  entry,
  onClose,
}: {
  entry: AuditEntry | null;
  onClose: () => void;
}) {
  const action = entry ? describeAction(entry) : null;
  const details = entry ? Object.entries(entry.details) : [];
  // Amount and currency read better together: "Rs 1,500".
  const money =
    entry &&
    typeof entry.details.amountMinor === "number" &&
    typeof entry.details.currency === "string"
      ? formatMoney(entry.details.amountMinor, entry.details.currency)
      : null;
  const rows = details.filter(
    ([k]) => !(money && (k === "amountMinor" || k === "currency")),
  );

  return (
    <Drawer
      open={entry !== null}
      onClose={onClose}
      title={action?.label ?? "Audit entry"}
      description={entry ? formatDateTime(entry.at) : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {entry ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <ResultBadge result={entry.result} />
            <span className="font-mono text-xs text-ink-muted">
              {entry.action}
            </span>
          </div>

          <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-3 text-sm">
            <dt className="font-semibold text-ink-secondary">Administrator</dt>
            <dd className="min-w-0 break-words">
              {adminName(entry)}
              {entry.admin?.fullName && entry.admin.email ? (
                <span className="block text-xs text-ink-secondary">
                  {entry.admin.email}
                </span>
              ) : null}
              {!entry.admin?.id && entry.admin?.email ? (
                <span className="block text-xs text-ink-secondary">
                  Email typed at sign-in; not an admin account
                </span>
              ) : null}
            </dd>

            <dt className="font-semibold text-ink-secondary">When</dt>
            <dd>
              {formatDateTime(entry.at)}{" "}
              <span className="text-ink-secondary">
                ({formatRelative(entry.at)})
              </span>
            </dd>

            <dt className="font-semibold text-ink-secondary">Affected</dt>
            <dd className="min-w-0 break-words">
              {entry.target ? (
                <>
                  {entry.target.type === "user" && entry.target.id ? (
                    <Link
                      to={`/users/${entry.target.id}`}
                      className="focus-ring rounded font-semibold text-primary hover:underline"
                    >
                      {entry.target.label ?? "Open this user"}
                    </Link>
                  ) : (
                    (entry.target.label ?? entry.target.id ?? "—")
                  )}
                  <span className="block text-xs text-ink-secondary capitalize">
                    {entry.target.type.replace(/_/g, " ")}
                  </span>
                </>
              ) : (
                "—"
              )}
            </dd>

            <dt className="font-semibold text-ink-secondary">IP address</dt>
            <dd className="font-mono text-xs leading-5">{entry.ip ?? "—"}</dd>

            {money ? (
              <>
                <dt className="font-semibold text-ink-secondary">Amount</dt>
                <dd>{money}</dd>
              </>
            ) : null}
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-semibold text-ink-secondary">
                  {detailLabel(k)}
                </dt>
                <dd className="min-w-0 break-words">{detailValue(k, v)}</dd>
              </div>
            ))}
          </dl>

          <p className="flex items-start gap-2 rounded-card bg-surface-sunken px-3 py-2.5 text-xs text-ink-secondary">
            <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            Entry #{entry.id}. Audit entries are permanent: nobody can change or
            delete them.
          </p>
        </div>
      ) : null}
    </Drawer>
  );
}

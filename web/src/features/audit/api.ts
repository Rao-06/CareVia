import {
  Ban,
  CreditCard,
  FileDown,
  KeyRound,
  Layers,
  LogIn,
  LogOut,
  MonitorX,
  Pencil,
  Receipt,
  RotateCcw,
  ShieldPlus,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { apiRequest } from "@/services/api";
import type { DateRange } from "@/utils/date-range";

/**
 * The admin audit log (super administrators only). Read-only: the database
 * itself refuses to change or delete entries. Entries hold who did what to
 * which account, never medical information, passwords or tokens.
 */

export type AuditResult = "success" | "failure" | "denied";
export type AuditCategory =
  "account" | "users" | "billing" | "plans" | "reports";

export interface AuditEntry {
  id: string;
  at: string;
  admin: {
    id: string | null;
    email: string | null;
    fullName: string | null;
  } | null;
  action: string;
  target: { type: string; id: string | null; label: string | null } | null;
  result: AuditResult;
  details: Record<string, unknown>;
  ip: string | null;
}

export interface AuditLogQuery {
  search?: string;
  category?: AuditCategory;
  /** 'problem': failed or denied. */
  result?: AuditResult | "problem";
  admin?: string;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface AuditLogPage {
  items: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    total: number;
    problems: number;
    signIns: number;
    failedSignIns: number;
    admins: number;
  };
  admins: { email: string; fullName: string | null }[];
}

export const listAuditLog = (
  range: DateRange,
  tz: string,
  query: AuditLogQuery,
  signal?: AbortSignal,
) =>
  apiRequest<AuditLogPage>("GET", "/admin/audit-log", {
    query: { ...range, tz, ...query },
    signal,
  });

export const AUDIT_CATEGORIES: { value: AuditCategory; label: string }[] = [
  { value: "account", label: "Sign-in and admin accounts" },
  { value: "users", label: "User accounts" },
  { value: "billing", label: "Subscriptions and payments" },
  { value: "plans", label: "Plans" },
  { value: "reports", label: "Reports" },
];

interface ActionInfo {
  /** What happened, in plain words, e.g. "Deactivated a user". */
  label: string;
  icon: LucideIcon;
  /** Shown instead of `label` when the action did not succeed. */
  failedLabel?: string;
}

const ACTIONS: Record<string, ActionInfo> = {
  "admin.login": {
    label: "Signed in",
    failedLabel: "Sign-in failed",
    icon: LogIn,
  },
  "admin.logout": { label: "Signed out", icon: LogOut },
  "admin.password_change": { label: "Changed their password", icon: KeyRound },
  "admin.password_reset_request": {
    label: "Asked for a password reset code",
    icon: KeyRound,
  },
  "admin.password_change_undone": {
    label: "Undid a password change (“This wasn’t me”)",
    icon: KeyRound,
  },
  "admin.password_reset": {
    label: "Reset their password by email",
    failedLabel: "Password reset failed",
    icon: KeyRound,
  },
  "admin.profile_update": {
    label: "Updated their admin profile",
    icon: UserCog,
  },
  "admin.sessions_revoke": {
    label: "Signed out their other devices",
    icon: MonitorX,
  },
  "admin.create": { label: "Admin account created", icon: ShieldPlus },
  "admin.email_change": { label: "Admin email changed", icon: UserCog },
  "user.update": { label: "Edited a user’s details", icon: Pencil },
  "user.deactivate": { label: "Deactivated a user", icon: UserX },
  "user.reactivate": { label: "Reactivated a user", icon: UserCheck },
  "user.delete": { label: "Deleted a user", icon: Trash2 },
  "subscription.activate": { label: "Started Premium", icon: CreditCard },
  "subscription.extend": { label: "Extended Premium", icon: CreditCard },
  "subscription.cancel": { label: "Cancelled Premium", icon: XCircle },
  "payment.void": { label: "Voided a payment", icon: Ban },
  "payment_request.approve": {
    label: "Approved a payment request",
    icon: Receipt,
  },
  "payment_request.reject": {
    label: "Rejected a payment request",
    icon: Receipt,
  },
  "plan.update": { label: "Changed a plan", icon: Layers },
  "plan.create": { label: "Added a Premium offer", icon: Layers },
  "plan.delete": { label: "Deleted a Premium offer", icon: Trash2 },
  "plan.plans_off": { label: "Turned plans off (everything free)", icon: Layers },
  "plan.plans_on": { label: "Turned plans back on", icon: Layers },
  "report.export": { label: "Exported a report", icon: FileDown },
};

/** "user.some_thing" → "User: some thing", for actions added later without a label here. */
const fallbackLabel = (action: string) => {
  const [area, ...rest] = action.split(".");
  const what = rest.join(" ").replace(/_/g, " ");
  return `${(area ?? "").charAt(0).toUpperCase()}${(area ?? "").slice(1)}${what ? `: ${what}` : ""}`;
};

export function describeAction(entry: Pick<AuditEntry, "action" | "result">): {
  label: string;
  icon: LucideIcon;
} {
  const info = ACTIONS[entry.action];
  if (!info)
    return {
      label: fallbackLabel(entry.action),
      icon: entry.result === "success" ? RotateCcw : XCircle,
    };
  return {
    label:
      entry.result !== "success" && info.failedLabel
        ? info.failedLabel
        : info.label,
    icon: info.icon,
  };
}

/** Readable names for the reasons and fields stored with an entry. */
const DETAIL_LABELS: Record<string, string> = {
  reason: "Reason",
  fields: "Fields changed",
  paymentId: "Payment",
  amountMinor: "Amount",
  currency: "Currency",
  paidOn: "Paid on",
  days: "Days",
  method: "Method",
  plan: "Plan",
  kind: "Report",
  requestId: "Payment request",
  otherSessionsEnded: "Other devices signed out",
  sessionsEnded: "Devices signed out",
  caregiverConnectionsEnded: "Caregiver connections ended",
  endedEarly: "Ended early",
  plansEnabled: "Plans on",
  shownFrom: "Shown before",
  shownTo: "Shown after",
  format: "Format",
  from: "From",
  to: "To",
};

const REASONS: Record<string, string> = {
  wrong_password: "Wrong password",
  unknown_email: "No admin account with this email",
  account_disabled: "Admin account is disabled",
  code_email_failed: "The sign-in code email could not be sent",
  wrong_code: "Wrong code from the email",
  wrong_current_password: "Current password was wrong",
  email_in_use: "That email is used by another account",
};

export const detailLabel = (key: string) =>
  DETAIL_LABELS[key] ??
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

export function detailValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "reason" && typeof value === "string")
    return REASONS[value] ?? value.replace(/_/g, " ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export const RESULT_LABELS: Record<AuditResult, string> = {
  success: "Succeeded",
  failure: "Failed",
  denied: "Denied",
};

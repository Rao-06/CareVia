import type { Request } from 'express';

import type { Queryable } from '../db.js';
import type { AuthedAdmin } from './session.js';

/**
 * Writes one entry to the append-only admin audit log (db/02-admin.sql).
 *
 * Record WHO did WHAT to WHICH account and whether it worked. Never put
 * medical information in `details` (medicines, prescriptions, doses, health
 * notes), and never passwords or tokens.
 */
export interface AuditEntry {
  /** The admin who acted; omit for a failed sign-in by an unknown email. */
  admin?: Pick<AuthedAdmin, 'id' | 'email'> | null;
  /** Email typed at a failed sign-in, when there is no admin. */
  attemptedEmail?: string;
  action: string;
  target?: { type: string; id: string; label?: string };
  result: 'success' | 'failure' | 'denied';
  details?: Record<string, string | number | boolean | null>;
}

export async function recordAudit(db: Queryable, req: Request, entry: AuditEntry): Promise<void> {
  await db.query(
    `INSERT INTO admin_audit_log (admin_id, admin_email, action, target_type, target_id, target_label, result, details, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [
      entry.admin?.id ?? null,
      entry.admin?.email ?? entry.attemptedEmail ?? null,
      entry.action,
      entry.target?.type ?? null,
      entry.target?.id ?? null,
      entry.target?.label ?? null,
      entry.result,
      JSON.stringify(entry.details ?? {}),
      req.ip ?? null,
    ],
  );
}

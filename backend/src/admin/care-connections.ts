import type { Queryable } from '../db.js';
import { iso, isoOrNull } from '../db.js';

/**
 * A user's caregiver connections, as an administrator may see them
 * (Module 7): who is connected to whom, the connection's status and dates,
 * and the relationship the patient typed.
 *
 * PRIVACY. Deliberately never returned:
 * - invite codes (they would let someone accept the invitation);
 * - permission settings (they describe what medical information is shared);
 * - care_events descriptions, which can name medicines and doses. History
 *   is event types and times only, and dose activity is left out entirely.
 */

export type ConnectionStatus = 'pending' | 'active' | 'declined' | 'revoked' | 'left' | 'cancelled' | 'expired';
export type ConnectionEventType = 'invited' | 'accepted' | 'declined' | 'permissions_changed' | 'revoked' | 'cancelled' | 'left';

export interface Connection {
  id: string;
  /** The other person in the connection. `userId` is null when no Carevia account has the invited email. */
  person: { userId: string | null; name: string; email: string; accountStatus: 'active' | 'deactivated' | 'deleted' | null };
  relationship: string | null;
  status: ConnectionStatus;
  invitedAt: string;
  acceptedAt: string | null;
  endedAt: string | null;
  /** Only for a pending invitation. */
  inviteExpiresAt: string | null;
  history: { type: ConnectionEventType; at: string }[];
}

interface LinkRow {
  id: string;
  status: ConnectionStatus;
  invite_expires_at: unknown;
  relationship: string | null;
  created_at: unknown;
  accepted_at: unknown;
  updated_at: unknown;
  invited_name: string;
  invited_email: string;
  person_id: string | null;
  person_name: string | null;
  person_email: string | null;
  person_status: Connection['person']['accountStatus'];
}

const ENDED: ConnectionStatus[] = ['declined', 'revoked', 'left', 'cancelled', 'expired'];

export async function loadConnections(db: Queryable, user: { id: string; email: string }): Promise<{ caregivers: Connection[]; caringFor: Connection[] }> {
  // Expiry is applied lazily by the app (care.ts), so an old pending row may
  // really be expired: report what it is, without changing it.
  const cols = `l.id, l.status, l.invite_expires_at, l.relationship, l.created_at, l.accepted_at, l.updated_at`;

  const [asPatient, asCaregiver] = await Promise.all([
    // People this user invited to look after them.
    db.query<LinkRow>(
      `SELECT ${cols}, l.caregiver_name AS invited_name, l.caregiver_email AS invited_email,
              c.id AS person_id, c.full_name AS person_name, c.email AS person_email, c.status AS person_status
         FROM care_links l
         -- An invitation is tied to an account only when accepted; until
         -- then, the account (if any) is the one with the invited email.
         LEFT JOIN users c ON (l.caregiver_user_id IS NOT NULL AND c.id = l.caregiver_user_id)
                           OR (l.caregiver_user_id IS NULL AND lower(c.email) = lower(l.caregiver_email))
        WHERE l.patient_user_id = $1
        ORDER BY l.created_at DESC`,
      [user.id],
    ),
    // People this user looks after, or was invited to. A declined or
    // unanswered invitation has no caregiver account yet, so it is matched by
    // the email address it was sent to.
    db.query<LinkRow>(
      `SELECT ${cols}, l.patient_name AS invited_name, '' AS invited_email,
              p.id AS person_id, p.full_name AS person_name, p.email AS person_email, p.status AS person_status
         FROM care_links l
         JOIN users p ON p.id = l.patient_user_id
        WHERE l.caregiver_user_id = $1
           OR (l.caregiver_user_id IS NULL AND lower(l.caregiver_email) = lower($2))
        ORDER BY l.created_at DESC`,
      [user.id, user.email],
    ),
  ]);

  const ids = [...asPatient.rows, ...asCaregiver.rows].map((r) => r.id);
  const events = ids.length
    ? await db.query<{ link_id: string; type: ConnectionEventType; at: unknown }>(
        `SELECT link_id, type, at FROM care_events
          WHERE link_id = ANY($1::uuid[]) AND type <> 'dose_recorded'
          ORDER BY at, id`,
        [ids],
      )
    : { rows: [] };
  const historyOf = new Map<string, Connection['history']>();
  for (const e of events.rows) {
    const list = historyOf.get(e.link_id) ?? [];
    list.push({ type: e.type, at: iso(e.at) });
    historyOf.set(e.link_id, list);
  }

  const now = Date.now();
  const toConnection = (r: LinkRow): Connection => {
    const lapsed = r.status === 'pending' && new Date(iso(r.invite_expires_at)).getTime() <= now;
    const status: ConnectionStatus = lapsed ? 'expired' : r.status;
    return {
      id: r.id,
      person: {
        userId: r.person_id,
        name: r.person_name ?? r.invited_name,
        email: r.person_email ?? r.invited_email,
        accountStatus: r.person_status,
      },
      relationship: r.relationship?.trim() || null,
      status,
      invitedAt: iso(r.created_at),
      acceptedAt: isoOrNull(r.accepted_at),
      endedAt: lapsed ? iso(r.invite_expires_at) : ENDED.includes(status) ? iso(r.updated_at) : null,
      inviteExpiresAt: status === 'pending' ? iso(r.invite_expires_at) : null,
      history: historyOf.get(r.id) ?? [],
    };
  };

  return { caregivers: asPatient.rows.map(toConnection), caringFor: asCaregiver.rows.map(toConnection) };
}

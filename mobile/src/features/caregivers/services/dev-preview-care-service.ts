import { getDoseStatus } from '@/features/dashboard/logic/dose-status';
import { medicineService } from '@/features/medicines/services';
import { peekPreviewProfile } from '@/features/profile/services/dev-preview-profile-service';
import { dosesForDay } from '@/features/schedules/logic/generate-doses';
import { doseLogService, scheduleService } from '@/features/schedules/services';
import type { DoseAction, DoseRecord, ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_VALID_DAYS,
  PERMISSION_INFO,
  PERMISSION_ORDER,
} from '../constants';
import {
  CareError,
  type CareActor,
  type CareEvent,
  type CareEventType,
  type CareLink,
  type CarePermissions,
  type CareService,
  type InviteInput,
  type PatientView,
} from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — STANDS IN FOR THE CARE SERVER.
 *
 * Links, invitations and the access history live in memory until the app
 * closes. To try it, use two accounts on the same phone: invite as the
 * patient, sign out, then sign in as the caregiver and enter the code.
 *
 * Every rule a real server must enforce is enforced HERE, not in the screens:
 * - Only the patient can invite, change permissions or remove access.
 * - An invitation works once, only for the invited email, and expires.
 * - A caregiver only receives data for permissions the patient turned on;
 *   anything not shared is never returned at all.
 * - A caregiver can only mark doses if allowed, only today's doses that are
 *   due or missed, and can only undo their own records.
 * - Every change is written to the access history the patient can see.
 */

const SIMULATED_DELAY_MS = 350;
const DAY_MS = 86_400_000;

const links = new Map<string, CareLink>();
const events: CareEvent[] = [];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const normaliseEmail = (email: string) => email.trim().toLowerCase();
const normaliseCode = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function newInviteCode(): string {
  const inUse = new Set([...links.values()].map((l) => l.inviteCode).filter(Boolean));
  for (;;) {
    let code = '';
    for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
      code += INVITE_CODE_ALPHABET[Math.floor(Math.random() * INVITE_CODE_ALPHABET.length)];
    }
    if (!inUse.has(code)) return code;
  }
}

function log(link: CareLink, type: CareEventType, description: string) {
  events.push({
    id: newId('evt'),
    linkId: link.id,
    patientUserId: link.patientUserId,
    at: new Date().toISOString(),
    type,
    description,
  });
}

function save(link: CareLink): CareLink {
  links.set(link.id, link);
  return link;
}

/** Pending invitations past their expiry become 'expired' the next time they are looked at. */
function expireIfNeeded(link: CareLink, now = new Date()): CareLink {
  if (link.status === 'pending' && new Date(link.inviteExpiresAt).getTime() <= now.getTime()) {
    const expired = save({
      ...link,
      status: 'expired',
      inviteCode: null,
      updatedAt: now.toISOString(),
    });
    log(expired, 'cancelled', 'The invitation expired without being accepted.');
    return expired;
  }
  return link;
}

function ownLinkOrThrow(patient: CareActor, linkId: string): CareLink {
  const link = links.get(linkId);
  if (!link || link.patientUserId !== patient.userId) throw new CareError('This caregiver could not be found.');
  return expireIfNeeded(link);
}

function caregiverLinkOrThrow(caregiver: CareActor, linkId: string): CareLink {
  const link = links.get(linkId);
  if (!link || link.caregiverUserId !== caregiver.userId || link.status !== 'active') {
    throw new CareError('You no longer have access to this person’s information.');
  }
  return link;
}

function pendingByCodeOrThrow(caregiver: CareActor, code: string): CareLink {
  const wanted = normaliseCode(code);
  const found = [...links.values()].find((l) => l.inviteCode === wanted);
  if (!found) throw new CareError('This code is not valid. Check it and try again.');
  const link = expireIfNeeded(found);
  if (link.status !== 'pending') throw new CareError('This invitation has expired. Ask for a new one.');
  if (link.patientUserId === caregiver.userId) throw new CareError('You cannot accept your own invitation.');
  if (normaliseEmail(link.caregiverEmail) !== normaliseEmail(caregiver.email)) {
    throw new CareError(
      'This invitation was sent to a different email address. Sign in with that account to accept it.',
    );
  }
  return link;
}

function describeChanges(before: CarePermissions, after: CarePermissions): string {
  const changes = PERMISSION_ORDER.filter((k) => before[k] !== after[k]).map(
    (k) => `${after[k] ? 'allowed' : 'stopped'} “${PERMISSION_INFO[k].label}”`,
  );
  return changes.join(', ');
}

async function patientTodayDoses(patientUserId: string, now: Date): Promise<ScheduledDose[]> {
  const [medicines, schedules, log] = await Promise.all([
    medicineService.list(patientUserId),
    scheduleService.list(patientUserId),
    doseLogService.list(patientUserId),
  ]);
  const active = new Map(medicines.filter((m) => m.status === 'active').map((m) => [m.id, m]));
  const records = new Map<string, DoseRecord>(
    log.map((e) => [e.doseId, { action: e.action, recordedAt: e.recordedAt, recordedBy: e.recordedBy }]),
  );
  return dosesForDay(now, schedules, active, records);
}

export const devPreviewCareService: CareService = {
  mode: 'development-preview',

  // ---------- Patient side ----------

  async listForPatient(patient) {
    await wait(SIMULATED_DELAY_MS);
    return [...links.values()]
      .filter((l) => l.patientUserId === patient.userId)
      .map((l) => expireIfNeeded(l))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createInvite(patient, input: InviteInput) {
    await wait(SIMULATED_DELAY_MS);
    const email = normaliseEmail(input.caregiverEmail);
    if (email === normaliseEmail(patient.email)) throw new CareError('You cannot invite yourself.');
    const existing = [...links.values()]
      .filter((l) => l.patientUserId === patient.userId)
      .map((l) => expireIfNeeded(l))
      .find((l) => normaliseEmail(l.caregiverEmail) === email && (l.status === 'pending' || l.status === 'active'));
    if (existing) {
      throw new CareError(
        existing.status === 'active'
          ? 'This person is already one of your caregivers.'
          : 'You have already invited this person. You can share the same code again.',
      );
    }

    const now = new Date();
    const link = save({
      id: newId('care'),
      patientUserId: patient.userId,
      patientName: patient.name,
      caregiverName: input.caregiverName.trim(),
      relationship: input.relationship,
      caregiverEmail: email,
      caregiverUserId: null,
      inviteCode: newInviteCode(),
      inviteExpiresAt: new Date(now.getTime() + INVITE_VALID_DAYS * DAY_MS).toISOString(),
      status: 'pending',
      permissions: { ...input.permissions },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      acceptedAt: null,
    });
    log(link, 'invited', `You invited ${link.caregiverName} (${email}).`);
    return link;
  },

  async updateDetails(patient, linkId, details) {
    await wait(SIMULATED_DELAY_MS);
    const link = ownLinkOrThrow(patient, linkId);
    if (link.status !== 'pending' && link.status !== 'active') {
      throw new CareError('This caregiver no longer has access, so their details cannot be changed.');
    }
    const caregiverName = details.caregiverName.trim();
    if (caregiverName.length < 2 || caregiverName.length > 80) throw new CareError('Please enter their name.');
    const relationship = details.relationship?.trim().slice(0, 40) || null;
    // Not an access change, so not written to the access history (as on the server).
    return save({ ...link, caregiverName, relationship, updatedAt: new Date().toISOString() });
  },

  async updatePermissions(patient, linkId, permissions) {
    await wait(SIMULATED_DELAY_MS);
    const link = ownLinkOrThrow(patient, linkId);
    if (link.status !== 'pending' && link.status !== 'active') {
      throw new CareError('This caregiver no longer has access, so there is nothing to change.');
    }
    const summary = describeChanges(link.permissions, permissions);
    const next = save({
      ...link,
      permissions: { ...permissions },
      updatedAt: new Date().toISOString(),
    });
    if (summary) log(next, 'permissions_changed', `You ${summary}.`);
    return next;
  },

  async revoke(patient, linkId) {
    await wait(SIMULATED_DELAY_MS);
    const link = ownLinkOrThrow(patient, linkId);
    if (link.status === 'pending') {
      const next = save({
        ...link,
        status: 'cancelled',
        inviteCode: null,
        updatedAt: new Date().toISOString(),
      });
      log(next, 'cancelled', 'You cancelled the invitation.');
      return next;
    }
    if (link.status === 'active') {
      const next = save({
        ...link,
        status: 'revoked',
        updatedAt: new Date().toISOString(),
      });
      log(next, 'revoked', `You removed ${link.caregiverName}’s access.`);
      return next;
    }
    return link;
  },

  async listEvents(patient, linkId) {
    await wait(SIMULATED_DELAY_MS);
    ownLinkOrThrow(patient, linkId);
    return events.filter((e) => e.linkId === linkId).sort((a, b) => b.at.localeCompare(a.at));
  },

  // ---------- Caregiver side ----------

  async listForCaregiver(caregiver) {
    await wait(SIMULATED_DELAY_MS);
    return [...links.values()]
      .filter((l) => l.caregiverUserId === caregiver.userId && l.status === 'active')
      .sort((a, b) => a.patientName.localeCompare(b.patientName));
  },

  async previewInvite(caregiver, code) {
    await wait(SIMULATED_DELAY_MS);
    const link = pendingByCodeOrThrow(caregiver, code);
    return {
      linkId: link.id,
      patientName: link.patientName,
      permissions: { ...link.permissions },
      expiresAt: link.inviteExpiresAt,
    };
  },

  async acceptInvite(caregiver, code) {
    await wait(SIMULATED_DELAY_MS);
    const link = pendingByCodeOrThrow(caregiver, code);
    const now = new Date().toISOString();
    const next = save({
      ...link,
      status: 'active',
      caregiverUserId: caregiver.userId,
      caregiverName: link.caregiverName || caregiver.name,
      inviteCode: null,
      acceptedAt: now,
      updatedAt: now,
    });
    log(next, 'accepted', `${next.caregiverName} accepted your invitation.`);
    return next;
  },

  async declineInvite(caregiver, code) {
    await wait(SIMULATED_DELAY_MS);
    const link = pendingByCodeOrThrow(caregiver, code);
    const next = save({
      ...link,
      status: 'declined',
      inviteCode: null,
      updatedAt: new Date().toISOString(),
    });
    log(next, 'declined', `${next.caregiverName} declined your invitation.`);
  },

  async leave(caregiver, linkId) {
    await wait(SIMULATED_DELAY_MS);
    const link = caregiverLinkOrThrow(caregiver, linkId);
    if (link.leaveRequestedAt) return link;
    const now = new Date().toISOString();
    const next = save({ ...link, leaveRequestedAt: now, updatedAt: now });
    log(next, 'leave_requested', `${next.caregiverName} asked to stop being your caregiver.`);
    return next;
  },

  async cancelLeave(caregiver, linkId) {
    await wait(SIMULATED_DELAY_MS);
    const link = caregiverLinkOrThrow(caregiver, linkId);
    if (!link.leaveRequestedAt) return link;
    return save({ ...link, leaveRequestedAt: null, updatedAt: new Date().toISOString() });
  },

  async approveLeave(patient, linkId) {
    await wait(SIMULATED_DELAY_MS);
    const link = ownLinkOrThrow(patient, linkId);
    if (link.status !== 'active' || !link.leaveRequestedAt) {
      throw new CareError('There is no request to stop helping.');
    }
    const next = save({ ...link, status: 'left', leaveRequestedAt: null, updatedAt: new Date().toISOString() });
    log(next, 'left', `${next.caregiverName} stopped being your caregiver.`);
    return next;
  },

  async declineLeave(patient, linkId) {
    await wait(SIMULATED_DELAY_MS);
    const link = ownLinkOrThrow(patient, linkId);
    if (link.status !== 'active' || !link.leaveRequestedAt) {
      throw new CareError('There is no request to stop helping.');
    }
    const next = save({ ...link, leaveRequestedAt: null, updatedAt: new Date().toISOString() });
    log(next, 'leave_declined', `You asked ${next.caregiverName} to keep helping.`);
    return next;
  },

  async getPatientView(caregiver, linkId, now): Promise<PatientView> {
    await wait(SIMULATED_DELAY_MS);
    const link = caregiverLinkOrThrow(caregiver, linkId);
    const p = link.permissions;
    const [medicines, todayDoses] = await Promise.all([
      p.viewMedicines ? medicineService.list(link.patientUserId) : Promise.resolve(null),
      p.viewTodayDoses ? patientTodayDoses(link.patientUserId, now) : Promise.resolve(null),
    ]);
    const health = p.viewHealthInfo ? (peekPreviewProfile(link.patientUserId)?.health ?? null) : null;
    return {
      link,
      medicines: medicines
        ? medicines.filter((m) => m.status === 'active').sort((a, b) => a.name.localeCompare(b.name))
        : null,
      todayDoses,
      health,
    };
  },

  async recordDose(caregiver, linkId, doseId, action: DoseAction, now) {
    await wait(SIMULATED_DELAY_MS);
    const link = caregiverLinkOrThrow(caregiver, linkId);
    if (!link.permissions.recordDoses || !link.permissions.viewTodayDoses) {
      throw new CareError('You are not allowed to mark doses for this person.');
    }
    const dose = (await patientTodayDoses(link.patientUserId, now)).find((d) => d.id === doseId);
    if (!dose) throw new CareError('This dose could not be found for today.');
    if (dose.record) throw new CareError('This dose has already been marked.');
    const status = getDoseStatus(dose, now);
    if (status !== 'due' && status !== 'missed')
      throw new CareError('Only doses that are due or missed can be marked.');

    await doseLogService.record(link.patientUserId, {
      doseId: dose.id,
      medicineId: dose.medicineId,
      scheduleId: dose.scheduleId,
      medicineName: dose.medicineName,
      strength: dose.strength,
      doseAmount: dose.doseAmount,
      scheduledAt: dose.scheduledAt,
      action,
      recordedAt: now.toISOString(),
      recordedBy: {
        role: 'caregiver',
        userId: caregiver.userId,
        name: link.caregiverName,
      },
    });
    log(
      link,
      'dose_recorded',
      `${link.caregiverName} marked ${dose.medicineName} (${formatTime(new Date(dose.scheduledAt))}) as ${action}.`,
    );
  },

  async undoDose(caregiver, linkId, doseId, now) {
    await wait(SIMULATED_DELAY_MS);
    const link = caregiverLinkOrThrow(caregiver, linkId);
    if (!link.permissions.recordDoses) throw new CareError('You are not allowed to change doses for this person.');
    const dose = (await patientTodayDoses(link.patientUserId, now)).find((d) => d.id === doseId);
    if (!dose?.record) throw new CareError('There is nothing to undo for this dose.');
    if (dose.record.recordedBy.userId !== caregiver.userId) {
      throw new CareError('You can only undo doses that you marked yourself.');
    }
    await doseLogService.clear(link.patientUserId, doseId);
    log(
      link,
      'dose_recorded',
      `${link.caregiverName} undid their record for ${dose.medicineName} (${formatTime(new Date(dose.scheduledAt))}).`,
    );
  },
};

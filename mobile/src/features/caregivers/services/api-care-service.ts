import { ApiError, apiRequest } from '@/services/api';

import {
  CareError,
  type CareEvent,
  type CareLink,
  type CareService,
  type InvitePreview,
  type PatientView,
} from '../types';

/**
 * Caregiver access through the Carevia backend. Every rule (who may invite,
 * accept, see or mark what) is enforced by the server; the signed-in person
 * comes from the token, so the `actor` arguments are not sent.
 */

async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, json?: unknown): Promise<T> {
  try {
    return await apiRequest<T>(method, path, json === undefined ? {} : { json });
  } catch (error) {
    throw new CareError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.');
  }
}

const id = (value: string) => encodeURIComponent(value);

export const apiCareService: CareService = {
  mode: 'backend',

  listForPatient: () => call<CareLink[]>('GET', '/care/links'),
  createInvite: (_patient, input) => call<CareLink>('POST', '/care/links', input),
  updatePermissions: (_patient, linkId, permissions) =>
    call<CareLink>('PUT', `/care/links/${id(linkId)}/permissions`, permissions),
  updateDetails: (_patient, linkId, details) =>
    call<CareLink>('PUT', `/care/links/${id(linkId)}/details`, details),
  revoke: (_patient, linkId) => call<CareLink>('POST', `/care/links/${id(linkId)}/revoke`),
  listEvents: (_patient, linkId) => call<CareEvent[]>('GET', `/care/links/${id(linkId)}/events`),

  listForCaregiver: () => call<CareLink[]>('GET', '/care/caring'),
  previewInvite: (_caregiver, code) => call<InvitePreview>('POST', '/care/invites/preview', { code }),
  acceptInvite: (_caregiver, code) => call<CareLink>('POST', '/care/invites/accept', { code }),
  declineInvite: (_caregiver, code) => call<void>('POST', '/care/invites/decline', { code }),
  leave: (_caregiver, linkId) => call<CareLink>('POST', `/care/caring/${id(linkId)}/leave`),
  cancelLeave: (_caregiver, linkId) => call<CareLink>('POST', `/care/caring/${id(linkId)}/leave/cancel`),
  approveLeave: (_patient, linkId) => call<CareLink>('POST', `/care/links/${id(linkId)}/leave/approve`),
  declineLeave: (_patient, linkId) => call<CareLink>('POST', `/care/links/${id(linkId)}/leave/decline`),
  // The server uses its own clock and the patient's time zone for "today".
  getPatientView: (_caregiver, linkId) => call<PatientView>('GET', `/care/caring/${id(linkId)}/view`),
  recordDose: (_caregiver, linkId, doseId, action) =>
    call<void>('PUT', `/care/caring/${id(linkId)}/doses/${id(doseId)}`, {
      action,
    }),
  undoDose: (_caregiver, linkId, doseId) => call<void>('DELETE', `/care/caring/${id(linkId)}/doses/${id(doseId)}`),
};

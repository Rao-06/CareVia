import type { AccountStatus } from '@/components/ui';
import { apiRequest } from '@/services/api';
import type { DateRange, Granularity } from '@/utils/date-range';

/**
 * Caregiver overview (Module 11). Counts, names, emails and dates only: the
 * backend never sends what a caregiver can see, dose activity or anything
 * medical.
 */

export interface BucketCount {
  bucket: string;
  count: number;
}

export type ConnectionStatusKey = 'active' | 'pending' | 'declined' | 'expired' | 'cancelled' | 'revoked' | 'left';

export interface CaregiverOverview {
  range: DateRange & { tz: string; granularity: Granularity };
  caregivers: number;
  activeCaregivers: number;
  patientsWithCaregivers: number;
  activeConnections: number;
  averagePatientsPerCaregiver: number | null;
  newCaregivers: number;
  previousNewCaregivers: number;
  newConnections: number;
  previousNewConnections: number;
  invitationsSent: number;
  endedConnections: number;
  connectionStatus: Record<ConnectionStatusKey, number>;
  series: { newCaregivers: BucketCount[]; newConnections: BucketCount[]; invitations: BucketCount[]; endedConnections: BucketCount[] };
}

export type CaregiverSortKey = 'name' | 'patients' | 'firstConnected' | 'lastConnected';

export interface CaregiverListItem {
  id: string;
  fullName: string;
  email: string;
  status: AccountStatus;
  activePatients: number;
  patientsEver: number;
  firstConnectedAt: string | null;
  lastConnectedAt: string | null;
}

export interface CaregiverListQuery {
  search?: string;
  connection?: 'active' | 'ended';
  sort: CaregiverSortKey;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatusKey, { label: string; hint: string }> = {
  active: { label: 'Connected', hint: 'Invitation accepted, still connected' },
  pending: { label: 'Waiting', hint: 'Invitation sent, not yet answered' },
  expired: { label: 'Expired', hint: 'Invitation not answered in time' },
  declined: { label: 'Declined', hint: 'The caregiver said no' },
  cancelled: { label: 'Cancelled', hint: 'The patient withdrew the invitation' },
  revoked: { label: 'Removed by patient', hint: 'The patient ended the connection' },
  left: { label: 'Caregiver left', hint: 'The caregiver ended the connection' },
};

export const getCaregiverOverview = (range: DateRange, tz: string, granularity: Granularity, signal?: AbortSignal) =>
  apiRequest<CaregiverOverview>('GET', '/admin/caregivers/overview', { query: { ...range, tz, granularity }, signal });

export const listCaregivers = (query: CaregiverListQuery, signal?: AbortSignal) =>
  apiRequest<{ items: CaregiverListItem[]; total: number; page: number; pageSize: number }>('GET', '/admin/caregivers', { query: { ...query }, signal });

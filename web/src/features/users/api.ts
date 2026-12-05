import type { AccountStatus, PlanName, SubscriptionStatus } from '@/components/ui';
import { apiRequest } from '@/services/api';

/**
 * Admin user management (backend: src/admin/users-routes.ts). Account fields
 * only: the backend never sends medicines, prescriptions or health details.
 */

export interface UserListItem {
  id: string;
  fullName: string;
  email: string;
  registeredAt: string;
  status: AccountStatus;
  plan: PlanName;
  subscriptionStatus: SubscriptionStatus;
  lastLoginAt: string | null;
}

export interface UserDetail extends UserListItem {
  phone: string;
  statusChangedAt: string | null;
  deletedAt: string | null;
}

export type UserSortKey = 'name' | 'email' | 'registeredAt' | 'lastLoginAt' | 'status';

export interface UserListQuery {
  search?: string;
  plan?: PlanName;
  status?: AccountStatus;
  registeredFrom?: string;
  registeredTo?: string;
  tz: string;
  sort: UserSortKey;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export interface UserListPage {
  items: UserListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserUpdate {
  fullName: string;
  email: string;
  phone: string;
}

export const listUsers = (query: UserListQuery, signal?: AbortSignal) =>
  apiRequest<UserListPage>('GET', '/admin/users', { query: { ...query }, signal });

export const getUser = (id: string, signal?: AbortSignal) => apiRequest<UserDetail>('GET', `/admin/users/${encodeURIComponent(id)}`, { signal });

export const updateUser = (id: string, update: UserUpdate) =>
  apiRequest<UserDetail>('PATCH', `/admin/users/${encodeURIComponent(id)}`, { json: update });

export const deactivateUser = (id: string) => apiRequest<UserDetail>('POST', `/admin/users/${encodeURIComponent(id)}/deactivate`);

export const reactivateUser = (id: string) => apiRequest<UserDetail>('POST', `/admin/users/${encodeURIComponent(id)}/reactivate`);

export const deleteUser = (id: string, confirmEmail: string) =>
  apiRequest<UserDetail & { caregiverConnectionsEnded: number }>('DELETE', `/admin/users/${encodeURIComponent(id)}`, { json: { confirmEmail } });

/* ---------- Caregiver connections (Module 7) ---------- */

export type ConnectionStatus = 'pending' | 'active' | 'declined' | 'revoked' | 'left' | 'cancelled' | 'expired';
export type ConnectionEventType = 'invited' | 'accepted' | 'declined' | 'permissions_changed' | 'revoked' | 'cancelled' | 'left';

/**
 * One caregiver connection, seen from the user whose page is open: `person`
 * is the other side. No invite codes, sharing settings or activity details:
 * the backend never sends them.
 */
export interface Connection {
  id: string;
  person: { userId: string | null; name: string; email: string; accountStatus: AccountStatus | null };
  relationship: string | null;
  status: ConnectionStatus;
  invitedAt: string;
  acceptedAt: string | null;
  endedAt: string | null;
  inviteExpiresAt: string | null;
  history: { type: ConnectionEventType; at: string }[];
}

export interface UserConnections {
  /** People this user invited to look after them. */
  caregivers: Connection[];
  /** People this user looks after, or was invited to. */
  caringFor: Connection[];
}

export const getUserConnections = (id: string, signal?: AbortSignal) =>
  apiRequest<UserConnections>('GET', `/admin/users/${encodeURIComponent(id)}/caregivers`, { signal });

import { apiRequest } from './client';

/**
 * Admin sign-in (backend: src/admin/auth-routes.ts). The session lives in an
 * HttpOnly cookie set by the backend: this code never sees or stores a token.
 */

export type AdminRole = 'super_admin' | 'admin';

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  /** When this admin last signed in before the current session, or null. */
  lastLoginAt: string | null;
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super administrator',
  admin: 'Administrator',
};

/** Step 2 of sign-in: a 6-digit code was emailed to the admin. */
export interface SignInCodeChallenge {
  challengeId: string;
  /** The address, partly hidden (e.g. "ad***@gmail.com"). */
  sentTo: string;
  expiresInMinutes: number;
}

/**
 * Step 1: email and password. When the server has email set up it answers
 * with a code challenge (finish with verifySignInCode); otherwise the admin
 * is signed in straight away.
 */
export async function signIn(
  email: string,
  password: string,
): Promise<{ admin: AdminProfile } | { challenge: SignInCodeChallenge }> {
  const r = await apiRequest<{ admin: AdminProfile } | ({ codeRequired: true } & SignInCodeChallenge)>('POST', '/admin/auth/login', {
    json: { email, password },
  });
  if ('admin' in r) return { admin: r.admin };
  return { challenge: { challengeId: r.challengeId, sentTo: r.sentTo, expiresInMinutes: r.expiresInMinutes } };
}

export async function verifySignInCode(challengeId: string, code: string): Promise<AdminProfile> {
  const { admin } = await apiRequest<{ admin: AdminProfile }>('POST', '/admin/auth/login/verify', { json: { challengeId, code } });
  return admin;
}

export function signOut(): Promise<void> {
  return apiRequest<void>('POST', '/admin/auth/logout');
}

export async function getCurrentAdmin(signal?: AbortSignal): Promise<AdminProfile> {
  const { admin } = await apiRequest<{ admin: AdminProfile }>('GET', '/admin/auth/me', { signal });
  return admin;
}

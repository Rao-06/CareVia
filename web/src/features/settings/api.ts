import { apiRequest } from '@/services/api';

/** The signed-in admin's own account and the server set-up (Module 14). */

export interface AdminSession {
  id: string;
  current: boolean;
  signedInAt: string;
  lastActiveAt: string;
  expiresAt: string;
  userAgent: string | null;
}

export interface SystemInfo {
  server: { version: string; environment: 'production' | 'development'; startedAt: string; time: string; timeZone: string };
  database: { connected: boolean; latencyMs: number; upToDate: boolean; schema: { file: string; label: string; applied: boolean }[] };
  security: { sessionHours: number; idleMinutes: number; secureCookie: boolean; trustProxy: string; signInLimit: string; minPasswordLength: number };
  features: {
    prescriptionReading: boolean;
    /** Which AI service reads prescriptions; missing on an older backend. */
    prescriptionReadingProvider?: 'claude' | 'gemini' | null;
    planLimitsEnforced: boolean;
    paymentGateway: boolean;
  };
  administrators: { active: number; superAdministrators: number } | null;
}

export const updateProfile = (fullName: string) =>
  apiRequest<{ admin: { fullName: string } }>('PATCH', '/admin/account/profile', { json: { fullName } });

export const changePassword = (currentPassword: string, newPassword: string) =>
  apiRequest<{ otherSessionsEnded: number }>('POST', '/admin/account/password', { json: { currentPassword, newPassword } });

export const getSessions = (signal?: AbortSignal) =>
  apiRequest<{ passwordChangedAt: string | null; sessions: AdminSession[] }>('GET', '/admin/account/sessions', { signal });

export const revokeOtherSessions = () => apiRequest<{ sessionsEnded: number }>('POST', '/admin/account/sessions/revoke-others');

export const getSystemInfo = (signal?: AbortSignal) => apiRequest<SystemInfo>('GET', '/admin/system', { signal });

/** "Chrome on Windows" from a browser's user-agent text. Best effort, for display only. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /node|undici|curl|python/i.test(ua)
              ? 'A script or tool'
              : 'A browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

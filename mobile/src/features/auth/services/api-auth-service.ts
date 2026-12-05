import * as SecureStore from 'expo-secure-store';

import { ApiError, apiRequest, secureTokenStorage, setAccessToken } from '@/services/api';

import { AuthError, type AuthService, type AuthSession, type AuthUser, type InvitationInfo } from '../types';

/**
 * Real sign-in against the Carevia backend (JWT).
 * - Passwords go to the server over the connection only; they are never stored on the phone.
 * - The token is kept in the phone's secure store, so the patient stays signed in.
 * - The account's name/email/phone are cached in the secure store too, so the
 *   app can open while offline; the server is re-checked whenever it is reachable.
 */

const USER_KEY = 'carevia.session-user';
const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

interface AuthResponse {
  token: string;
  user: AuthUser;
}

function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (error instanceof ApiError) {
    if (error.status === 0) return new AuthError('network', error.message);
    if (error.code === 'invalid_credentials') return new AuthError('invalid_credentials', error.message);
    if (error.code === 'email_in_use') return new AuthError('email_in_use', error.message);
    if (error.code === 'password_reset_unavailable') return new AuthError('unavailable', error.message);
    if (['invalid_reset_code', 'reset_code_locked', 'invalid_verification_code', 'verification_code_locked'].includes(error.code)) {
      return new AuthError('invalid_code', error.message);
    }
    if (error.code === 'email_not_verified') return new AuthError('email_not_verified', error.message);
    if (error.code === 'email_not_configured') return new AuthError('unavailable', error.message);
    if (error.code === 'care_error') return new AuthError('invitation', error.message);
    if (error.status === 429) return new AuthError('rate_limited', error.message);
    return new AuthError('unknown', error.message);
  }
  return new AuthError('unknown', 'Something went wrong. Please try again.');
}

async function startSession({ token, user }: AuthResponse): Promise<AuthSession> {
  setAccessToken(token);
  await secureTokenStorage.save(token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user), STORE_OPTIONS);
  return { user, mode: 'backend', accessToken: token };
}

async function clearSession() {
  setAccessToken(null);
  await Promise.all([
    secureTokenStorage.clear().catch(() => undefined),
    SecureStore.deleteItemAsync(USER_KEY, STORE_OPTIONS).catch(() => undefined),
  ]);
}

export const apiAuthService: AuthService = {
  mode: 'backend',

  async signIn({ email, password }) {
    try {
      const res = await apiRequest<AuthResponse>('POST', '/auth/login', {
        auth: false,
        json: { email, password, timeZone: deviceTimeZone() },
      });
      return await startSession(res);
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async register({ accountType, fullName, email, phone, password }) {
    try {
      const res = await apiRequest<AuthResponse | { verificationRequired: true; email: string }>('POST', '/auth/register', {
        auth: false,
        json: { accountType, fullName, email, phone, password, timeZone: deviceTimeZone() },
      });
      if ('verificationRequired' in res) return { verifyEmail: res.email };
      return { session: await startSession(res) };
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async checkInvitation(code) {
    try {
      return await apiRequest<InvitationInfo>('POST', '/auth/invitation', { auth: false, json: { code } });
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async registerWithInvitation({ code, fullName, phone, password }) {
    try {
      const res = await apiRequest<AuthResponse | { verificationRequired: true; email: string }>('POST', '/auth/register-caregiver', {
        auth: false,
        json: { code, fullName, phone, password, timeZone: deviceTimeZone() },
      });
      if ('verificationRequired' in res) return { verifyEmail: res.email };
      return { session: await startSession(res) };
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async verifyEmail({ email, code }) {
    try {
      const res = await apiRequest<AuthResponse>('POST', '/auth/verify-email', {
        auth: false,
        json: { email, code },
      });
      return await startSession(res);
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async resendVerificationCode(email) {
    try {
      await apiRequest('POST', '/auth/verify-email/resend', { auth: false, json: { email } });
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async confirmPasswordReset({ email, code, newPassword }) {
    try {
      await apiRequest('POST', '/auth/password-reset/confirm', { auth: false, json: { email, code, newPassword } });
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async requestPasswordReset(email) {
    try {
      await apiRequest('POST', '/auth/password-reset', {
        auth: false,
        json: { email },
      });
    } catch (error) {
      throw toAuthError(error);
    }
  },

  async signOut() {
    try {
      await apiRequest('POST', '/auth/logout');
    } catch {
      // Signing out on this phone always works, even offline; the token is deleted below.
    } finally {
      await clearSession();
    }
  },

  async restoreSession() {
    const token = await secureTokenStorage.load().catch(() => null);
    if (!token) return null;
    setAccessToken(token);
    try {
      const { user } = await apiRequest<{ user: AuthUser }>('GET', '/auth/me');
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user), STORE_OPTIONS);
      return { user, mode: 'backend', accessToken: token };
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        // Offline: open with the cached account; screens show their own connection errors.
        const cached = await SecureStore.getItemAsync(USER_KEY, STORE_OPTIONS).catch(() => null);
        if (cached)
          return {
            user: JSON.parse(cached) as AuthUser,
            mode: 'backend',
            accessToken: token,
          };
      }
      await clearSession();
      return null;
    }
  },

  async forgetSession() {
    await clearSession();
  },

  async refreshUser(session) {
    const { user } = await apiRequest<{ user: AuthUser }>('GET', '/auth/me');
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user), STORE_OPTIONS);
    return { ...session, user };
  },
};

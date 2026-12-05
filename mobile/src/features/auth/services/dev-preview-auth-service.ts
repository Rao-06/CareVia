import {
  AuthError,
  type AuthService,
  type AuthSession,
  type AuthUser,
  type LoginCredentials,
  type RegistrationDetails,
} from '../types';

/**
 * ⚠️ TEMPORARY DEVELOPMENT PREVIEW — NOT REAL AUTHENTICATION.
 *
 * Used when no backend address is configured (EXPO_PUBLIC_API_URL is empty).
 * This stand-in lets the app's screens and navigation be previewed:
 * - Any well-formed email and password "signs in". Passwords are NOT checked.
 * - Passwords are never stored, logged or kept in memory — they are ignored.
 * - Account details (name, email, phone) live only in memory and disappear
 *   when the app restarts.
 * - No emails are sent.
 *
 * Testing hook: emails ending in "@error.test" (a reserved test domain)
 * simulate a server failure, so the error states can be checked.
 *
 * With EXPO_PUBLIC_API_URL set, the app uses apiAuthService instead.
 */

const SIMULATED_DELAY_MS = 700;
const FAILURE_DOMAIN = '@error.test';

const previewAccounts = new Map<string, Omit<AuthUser, 'id'>>();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const normaliseEmail = (email: string) => email.trim().toLowerCase();

function simulateFailureIfRequested(email: string) {
  if (normaliseEmail(email).endsWith(FAILURE_DOMAIN)) {
    throw new AuthError('network', "We couldn't reach Carevia right now. Please check your connection and try again.");
  }
}

function previewSession(email: string, details?: Omit<AuthUser, 'id' | 'email'>): AuthSession {
  return {
    mode: 'development-preview',
    accessToken: null,
    user: {
      id: `preview:${email}`,
      email,
      fullName: details?.fullName ?? 'Preview Patient',
      phone: details?.phone ?? '',
      accountType: details?.accountType ?? 'patient',
    },
  };
}

export const devPreviewAuthService: AuthService = {
  mode: 'development-preview',

  async signIn({ email }: LoginCredentials) {
    await wait(SIMULATED_DELAY_MS);
    simulateFailureIfRequested(email);
    const key = normaliseEmail(email);
    return previewSession(key, previewAccounts.get(key));
  },

  async register({ accountType, fullName, email, phone }: RegistrationDetails) {
    await wait(SIMULATED_DELAY_MS);
    simulateFailureIfRequested(email);
    const key = normaliseEmail(email);
    if (previewAccounts.has(key)) {
      throw new AuthError('email_in_use', 'An account with this email already exists. Try signing in instead.');
    }
    const details = {
      fullName: fullName.trim(),
      email: key,
      phone: phone.trim(),
      accountType,
    };
    previewAccounts.set(key, details);
    // No email in preview mode, so no verification code: the account opens straight away.
    return { session: previewSession(key, details) };
  },

  async verifyEmail() {
    await wait(SIMULATED_DELAY_MS);
    throw new AuthError('unavailable', 'This is a preview: email addresses can only be verified when Carevia’s server is connected.');
  },

  async checkInvitation() {
    await wait(SIMULATED_DELAY_MS);
    throw new AuthError('unavailable', 'This is a preview: invitations work once Carevia’s server is connected.');
  },

  async registerWithInvitation() {
    await wait(SIMULATED_DELAY_MS);
    throw new AuthError('unavailable', 'This is a preview: invitations work once Carevia’s server is connected.');
  },

  async resendVerificationCode() {
    await wait(SIMULATED_DELAY_MS);
    throw new AuthError('unavailable', 'This is a preview: no email is sent until Carevia’s server is connected.');
  },

  async requestPasswordReset(email: string) {
    await wait(SIMULATED_DELAY_MS);
    simulateFailureIfRequested(email);
    // Nothing is sent in preview mode. The real backend emails a 6-digit code.
  },

  async confirmPasswordReset() {
    await wait(SIMULATED_DELAY_MS);
    // Honest: there is no account on a server to change in preview mode.
    throw new AuthError('unavailable', 'This is a preview: passwords can only be reset when Carevia’s server is connected.');
  },

  async signOut() {
    // No server session to end in preview mode.
  },

  async restoreSession() {
    // Preview sessions are never saved: closing the app signs out.
    return null;
  },

  async forgetSession() {},

  async refreshUser(session) {
    return session;
  },
};

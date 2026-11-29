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

  async register({ fullName, email, phone }: RegistrationDetails) {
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
    };
    previewAccounts.set(key, details);
    return previewSession(key, details);
  },

  async requestPasswordReset(email: string) {
    await wait(SIMULATED_DELAY_MS);
    simulateFailureIfRequested(email);
    // Nothing is sent in preview mode. The real backend will email a reset link.
  },

  async signOut() {
    // No server session to end in preview mode.
  },

  async restoreSession() {
    // Preview sessions are never saved: closing the app signs out.
    return null;
  },

  async forgetSession() {},
};

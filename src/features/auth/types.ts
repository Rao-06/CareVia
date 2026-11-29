/**
 * Authentication domain types. Screens and hooks depend only on these
 * interfaces, never on a concrete implementation, so the real backend can be
 * plugged in later without touching the UI.
 */

/** The signed-in patient's account identity (not their health data). */
export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
}

/**
 * Where the current session came from.
 * - 'development-preview': temporary local session; no server, no real sign-in.
 * - 'backend': a real session issued by the Carevia API (JWT).
 */
export type AuthMode = 'development-preview' | 'backend';

export interface AuthSession {
  user: AuthUser;
  mode: AuthMode;
  /**
   * Access token issued by the backend. Always null in development preview.
   * Stored only in the phone's encrypted secure store (see TokenStorage) —
   * never in plain AsyncStorage or SQLite.
   */
  accessToken: string | null;
}

export interface LoginCredentials {
  email: string;
  /** Sent to the backend over HTTPS only. Never stored on the device. */
  password: string;
}

export interface RegistrationDetails {
  fullName: string;
  email: string;
  phone: string;
  /** Sent to the backend over HTTPS only. Never stored on the device. */
  password: string;
}

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_in_use'
  | 'network'
  /** The feature is not available on this server (e.g. password reset without email). */
  | 'unavailable'
  | 'unknown';

/** Error with a patient-friendly message that screens can show as-is. */
export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

/** Contract every authentication implementation must fulfil. */
export interface AuthService {
  readonly mode: AuthMode;
  signIn(credentials: LoginCredentials): Promise<AuthSession>;
  register(details: RegistrationDetails): Promise<AuthSession>;
  /** Starts password recovery. Must not reveal whether the email is registered. */
  requestPasswordReset(email: string): Promise<void>;
  signOut(session: AuthSession): Promise<void>;
  /** On app start: the saved session, if it is still valid. */
  restoreSession(): Promise<AuthSession | null>;
  /** Drops the saved session on this phone without calling the server (e.g. it expired). */
  forgetSession(): Promise<void>;
}

/** Secure token persistence, implemented with expo-secure-store (src/services/api/token-storage.ts). */
export interface TokenStorage {
  save(token: string): Promise<void>;
  load(): Promise<string | null>;
  clear(): Promise<void>;
}

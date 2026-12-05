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
  /**
   * 'caregiver': helps someone else with their medicines (Home shows the
   * people they help; no plans; cannot invite caregivers). Missing on older
   * saved sessions: treated as 'patient'.
   */
  accountType?: AccountType;
}

export type AccountType = 'patient' | 'caregiver';

export const isCaregiverAccount = (user: AuthUser | null | undefined) => user?.accountType === 'caregiver';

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
  accountType: AccountType;
  fullName: string;
  email: string;
  phone: string;
  /** Sent to the backend over HTTPS only. Never stored on the device. */
  password: string;
}

/** A caregiver signs up with the invitation code a patient sent them (the email comes from the invitation). */
export interface InvitationRegistration {
  code: string;
  fullName: string;
  phone: string;
  /** Sent to the backend over HTTPS only. Never stored on the device. */
  password: string;
}

/** Who sent an invitation, shown before a caregiver signs up with it. */
export interface InvitationInfo {
  patientName: string;
  caregiverName: string;
  relationship: string | null;
  /** The account is made for this email only. */
  email: string;
  /** An account with this email already exists: sign in and enter the code instead. */
  accountExists: boolean;
  /** The code works once, until this time. */
  expiresAt: string;
}

/** What sign-up returns: a session, or a code was emailed that must be entered first. */
export type RegistrationResult = { session: AuthSession } | { verifyEmail: string };

export interface EmailVerification {
  email: string;
  code: string;
}

export interface PasswordResetConfirmation {
  email: string;
  code: string;
  /** Sent to the backend over HTTPS only. Never stored on the device. */
  newPassword: string;
}

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_in_use'
  | 'network'
  /** The feature is not available on this server (e.g. password reset without email). */
  | 'unavailable'
  /** A wrong, expired, used or locked emailed code (password reset or email verification). */
  | 'invalid_code'
  /** The account's email address must be confirmed with the emailed code before signing in. */
  | 'email_not_verified'
  /** Too many codes or tries: wait and try again. */
  | 'rate_limited'
  /** An invitation code that is wrong, expired or already used. */
  | 'invitation'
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
  /** With email set up on the server, a code is emailed and no session starts until verifyEmail. */
  register(details: RegistrationDetails): Promise<RegistrationResult>;
  /** Who sent an invitation code (no account needed). */
  checkInvitation(code: string): Promise<InvitationInfo>;
  /** Caregiver sign-up with an invitation: the account is linked to the person who invited them. */
  registerWithInvitation(details: InvitationRegistration): Promise<RegistrationResult>;
  /** The emailed code: confirms the address and signs in. */
  verifyEmail(input: EmailVerification): Promise<AuthSession>;
  /** Emails a new verification code. */
  resendVerificationCode(email: string): Promise<void>;
  /** Asks the server to email a 6-digit reset code. Same answer whether or not the email has an account. */
  requestPasswordReset(email: string): Promise<void>;
  /** Sets a new password with the emailed code. Signs out every device; the patient then signs in again. */
  confirmPasswordReset(input: PasswordResetConfirmation): Promise<void>;
  signOut(session: AuthSession): Promise<void>;
  /** On app start: the saved session, if it is still valid. */
  restoreSession(): Promise<AuthSession | null>;
  /** Reads the account again from the server (e.g. it became a caregiver account). */
  refreshUser(session: AuthSession): Promise<AuthSession>;
  /** Drops the saved session on this phone without calling the server (e.g. it expired). */
  forgetSession(): Promise<void>;
}

/** Secure token persistence, implemented with expo-secure-store (src/services/api/token-storage.ts). */
export interface TokenStorage {
  save(token: string): Promise<void>;
  load(): Promise<string | null>;
  clear(): Promise<void>;
}

import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setUnauthorizedHandler } from '@/services/api';

import { authService } from '../services';
import type {
  InvitationRegistration,
  AuthMode,
  AuthSession,
  EmailVerification,
  LoginCredentials,
  PasswordResetConfirmation,
  RegistrationDetails,
} from '../types';

interface AuthContextValue {
  session: AuthSession | null;
  isSignedIn: boolean;
  /** True while a saved sign-in is being checked at app start. */
  restoring: boolean;
  /** How sign-in works right now; screens use it to show the preview notice. */
  mode: AuthMode;
  signIn: (credentials: LoginCredentials) => Promise<void>;
  /** Returns the address a verification code was emailed to (then use verifyEmail), or null when signed in. */
  register: (details: RegistrationDetails) => Promise<string | null>;
  /** Caregiver sign-up with an invitation code. Returns the email to verify, or null when signed in. */
  registerWithInvitation: (details: InvitationRegistration) => Promise<string | null>;
  verifyEmail: (input: EmailVerification) => Promise<void>;
  resendVerificationCode: (email: string) => Promise<void>;
  /** Reads the account again (e.g. after accepting an invitation it may become a caregiver account). */
  refreshUser: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (input: PasswordResetConfirmation) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Holds the current session for the whole app.
 * - Backend: the token is saved in the phone's secure store, so the patient
 *   stays signed in; it is checked with the server at start-up. If the server
 *   later says it is no longer valid, the patient is signed out.
 * - Development preview: the session lives in memory only.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [restoring, setRestoring] = useState(authService.mode === 'backend');

  useEffect(() => {
    let active = true;
    authService
      .restoreSession()
      .then((restored) => active && setSession(restored))
      .catch(() => undefined)
      .finally(() => active && setRestoring(false));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      authService.forgetSession().catch(() => undefined);
      setSession(null);
      Image.clearMemoryCache().catch(() => undefined);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback(async (credentials: LoginCredentials) => {
    setSession(await authService.signIn(credentials));
  }, []);

  const register = useCallback(async (details: RegistrationDetails) => {
    const result = await authService.register(details);
    if ('verifyEmail' in result) return result.verifyEmail;
    setSession(result.session);
    return null;
  }, []);

  const registerWithInvitation = useCallback(async (details: InvitationRegistration) => {
    const result = await authService.registerWithInvitation(details);
    if ('verifyEmail' in result) return result.verifyEmail;
    setSession(result.session);
    return null;
  }, []);

  const verifyEmail = useCallback(async (input: EmailVerification) => {
    setSession(await authService.verifyEmail(input));
  }, []);

  const resendVerificationCode = useCallback((email: string) => authService.resendVerificationCode(email), []);

  const refreshUser = useCallback(async () => {
    if (!session) return;
    try {
      setSession(await authService.refreshUser(session));
    } catch {
      // Offline: keep the account as it is; it is read again on the next start.
    }
  }, [session]);

  const requestPasswordReset = useCallback((email: string) => authService.requestPasswordReset(email), []);
  const confirmPasswordReset = useCallback((input: PasswordResetConfirmation) => authService.confirmPasswordReset(input), []);

  const signOut = useCallback(async () => {
    if (session) {
      try {
        await authService.signOut(session);
      } finally {
        setSession(null);
        // Prescription and profile photos are kept in memory only; drop them so the next person cannot see them.
        Image.clearMemoryCache().catch(() => undefined);
      }
    }
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isSignedIn: session !== null,
      restoring,
      mode: authService.mode,
      signIn,
      register,
      registerWithInvitation,
      verifyEmail,
      resendVerificationCode,
      refreshUser,
      requestPasswordReset,
      confirmPasswordReset,
      signOut,
    }),
    [
      session,
      restoring,
      signIn,
      register,
      registerWithInvitation,
      verifyEmail,
      resendVerificationCode,
      refreshUser,
      requestPasswordReset,
      confirmPasswordReset,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}

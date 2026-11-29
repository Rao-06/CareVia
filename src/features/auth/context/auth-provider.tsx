import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setUnauthorizedHandler } from '@/services/api';

import { authService } from '../services';
import type { AuthMode, AuthSession, LoginCredentials, RegistrationDetails } from '../types';

interface AuthContextValue {
  session: AuthSession | null;
  isSignedIn: boolean;
  /** True while a saved sign-in is being checked at app start. */
  restoring: boolean;
  /** How sign-in works right now; screens use it to show the preview notice. */
  mode: AuthMode;
  signIn: (credentials: LoginCredentials) => Promise<void>;
  register: (details: RegistrationDetails) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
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
    setSession(await authService.register(details));
  }, []);

  const requestPasswordReset = useCallback((email: string) => authService.requestPasswordReset(email), []);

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
      requestPasswordReset,
      signOut,
    }),
    [session, restoring, signIn, register, requestPasswordReset, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}

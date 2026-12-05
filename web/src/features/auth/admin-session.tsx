import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  ADMIN_SIGNED_OUT_EVENT,
  ApiError,
  getCurrentAdmin,
  isAbortError,
  signIn as apiSignIn,
  verifySignInCode as apiVerifySignInCode,
  type SignInCodeChallenge,
  signOut as apiSignOut,
  type AdminProfile,
} from '@/services/api';

/**
 * Who is signed in to the admin dashboard.
 *
 * The browser can't read the session cookie (it's HttpOnly), so on start-up
 * we ask the backend (GET /admin/auth/me). This state only decides what to
 * SHOW: every admin API request is checked again by the backend.
 */
export type SessionState =
  | { status: 'checking' }
  | { status: 'signed-in'; admin: AdminProfile }
  /** `expired`: the backend ended the session (idle, expired, disabled). */
  | { status: 'signed-out'; reason: 'initial' | 'signed-out' | 'expired' }
  /** The backend couldn't be reached to check the session. */
  | { status: 'unreachable'; error: ApiError };

interface SessionApi {
  state: SessionState;
  /** Returns a code challenge when a code was emailed (finish with verifyCode), or null when signed in. */
  signIn: (email: string, password: string) => Promise<SignInCodeChallenge | null>;
  verifyCode: (challengeId: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Check the session again (after "unreachable"). */
  recheck: () => void;
  /** After the admin changes their own profile (Settings). */
  updateAdmin: (changes: Partial<Pick<AdminProfile, 'fullName'>>) => void;
}

const SessionContext = createContext<SessionApi | null>(null);

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getCurrentAdmin(controller.signal)
      .then((admin) => setState({ status: 'signed-in', admin }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        if (error instanceof ApiError && error.status === 401) setState({ status: 'signed-out', reason: 'initial' });
        else setState({ status: 'unreachable', error: error instanceof ApiError ? error : new ApiError(0, 'unexpected', 'Something went wrong.') });
      });
    return () => controller.abort();
  }, [attempt]);

  // Any API call that finds the session over sends the admin back to sign-in.
  useEffect(() => {
    const onSignedOut = () =>
      setState((current) => (current.status === 'signed-in' ? { status: 'signed-out', reason: 'expired' } : current));
    window.addEventListener(ADMIN_SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(ADMIN_SIGNED_OUT_EVENT, onSignedOut);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await apiSignIn(email, password);
    if ('challenge' in result) return result.challenge;
    setState({ status: 'signed-in', admin: result.admin });
    return null;
  }, []);

  const verifyCode = useCallback(async (challengeId: string, code: string) => {
    const admin = await apiVerifySignInCode(challengeId, code);
    setState({ status: 'signed-in', admin });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiSignOut();
    } catch (error) {
      // Already signed out on the server: that's the goal anyway.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    setState({ status: 'signed-out', reason: 'signed-out' });
  }, []);

  const recheck = useCallback(() => {
    setState({ status: 'checking' });
    setAttempt((n) => n + 1);
  }, []);

  const updateAdmin = useCallback((changes: Partial<Pick<AdminProfile, 'fullName'>>) => {
    setState((current) => (current.status === 'signed-in' ? { ...current, admin: { ...current.admin, ...changes } } : current));
  }, []);

  const api = useMemo(
    () => ({ state, signIn, verifyCode, signOut, recheck, updateAdmin }),
    [state, signIn, verifyCode, signOut, recheck, updateAdmin],
  );
  return <SessionContext value={api}>{children}</SessionContext>;
}

export function useAdminSession(): SessionApi {
  const api = use(SessionContext);
  if (!api) throw new Error('useAdminSession must be used inside <AdminSessionProvider>.');
  return api;
}

/** The signed-in admin. Only for components rendered behind <RequireAdmin>. */
export function useCurrentAdmin(): AdminProfile {
  const { state } = useAdminSession();
  if (state.status !== 'signed-in') throw new Error('useCurrentAdmin used outside a signed-in area.');
  return state.admin;
}

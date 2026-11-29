import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';

import { profileService } from '../services';
import type { PatientProfile, ProfileDataMode, ProfileUpdate } from '../types';

type LoadState =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; profile: PatientProfile };

interface ProfileContextValue {
  state: LoadState;
  /** Convenience: the loaded profile, or null while loading / after an error. */
  profile: PatientProfile | null;
  mode: ProfileDataMode;
  reload: () => void;
  /** Saves changes; throws on failure so the caller can show an error. */
  save: (update: ProfileUpdate) => Promise<void>;
  /** True right after a successful save, until the confirmation is dismissed. */
  justSaved: boolean;
  dismissSavedNotice: () => void;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

/**
 * Loads the signed-in patient's profile once and shares it with every screen
 * inside the signed-in area, so the dashboard and profile always agree.
 * Mounted by src/app/(app)/_layout.tsx, so it is discarded on sign-out.
 */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const user = session?.user ?? null;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    profileService
      .getProfile(user)
      .then((profile) => active && setState({ status: 'ready', profile }))
      .catch(
        () =>
          active &&
          setState({
            status: 'error',
            message: 'Your profile could not be loaded.',
          }),
      );
    return () => {
      active = false;
    };
  }, [user, attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const save = useCallback(
    async (update: ProfileUpdate) => {
      if (!user) throw new Error('Not signed in.');
      const profile = await profileService.updateProfile(user.id, update);
      setState({ status: 'ready', profile });
      setJustSaved(true);
    },
    [user],
  );

  const dismissSavedNotice = useCallback(() => setJustSaved(false), []);

  const value = useMemo<ProfileContextValue>(
    () => ({
      state,
      profile: state.status === 'ready' ? state.profile : null,
      mode: profileService.mode,
      reload,
      save,
      justSaved,
      dismissSavedNotice,
    }),
    [state, reload, save, justSaved, dismissSavedNotice],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('useProfile must be used inside <ProfileProvider>.');
  return context;
}

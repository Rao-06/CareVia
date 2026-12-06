import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/features/auth/context/auth-provider';

import { careService } from '../services';
import { CareError, type CareActor, type CareDetailsInput, type CareLink, type CarePermissions, type InviteInput } from '../types';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; myCaregivers: CareLink[]; peopleICareFor: CareLink[] };

interface CareContextValue {
  state: LoadState;
  /** People the signed-in patient invited (any status), newest first. */
  myCaregivers: CareLink[];
  /** Patients the signed-in user currently helps (active links only). */
  peopleICareFor: CareLink[];
  /** The signed-in person, as the care service sees them. */
  actor: CareActor | null;
  reload: () => void;
  invite: (input: InviteInput) => Promise<CareLink>;
  updatePermissions: (linkId: string, permissions: CarePermissions) => Promise<CareLink>;
  updateDetails: (linkId: string, details: CareDetailsInput) => Promise<CareLink>;
  revoke: (linkId: string) => Promise<CareLink>;
  acceptInvite: (code: string) => Promise<CareLink>;
  declineInvite: (code: string) => Promise<void>;
  /** Caregiver: asks the patient to approve stopping. */
  leave: (linkId: string) => Promise<CareLink>;
  cancelLeave: (linkId: string) => Promise<CareLink>;
  /** Patient: lets a caregiver who asked to stop go. */
  approveLeave: (linkId: string) => Promise<CareLink>;
  /** Patient: asks a caregiver who asked to stop to keep helping. */
  declineLeave: (linkId: string) => Promise<CareLink>;
}

const CareContext = createContext<CareContextValue | null>(null);

/** Turns any error into a message that is safe to show. */
export function toCareErrorMessage(error: unknown): string {
  if (error instanceof CareError) return error.message;
  return 'Something went wrong. Please try again.';
}

/**
 * Both sides of caregiver access for the signed-in person: the caregivers
 * they invited, and the people they help. Any account can be both.
 * Mounted in src/app/(app)/_layout.tsx.
 */
export function CareProvider({ children }: { children: ReactNode }) {
  const { session, refreshUser } = useAuth();
  const user = session?.user ?? null;
  const actor = useMemo<CareActor | null>(
    () => (user ? { userId: user.id, name: user.fullName, email: user.email } : null),
    [user],
  );
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!actor) return;
    let active = true;
    Promise.all([careService.listForPatient(actor), careService.listForCaregiver(actor)])
      .then(([myCaregivers, peopleICareFor]) => active && setState({ status: 'ready', myCaregivers, peopleICareFor }))
      .catch(
        () =>
          active &&
          setState({
            status: 'error',
            message: 'Caregiver information could not be loaded.',
          }),
      );
    return () => {
      active = false;
    };
  }, [actor, attempt]);

  /** Re-reads both lists in the background (keeps showing the current ones meanwhile). */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const requireActor = useCallback(() => {
    if (!actor) throw new Error('Not signed in.');
    return actor;
  }, [actor]);

  const invite = useCallback(
    async (input: InviteInput) => {
      const link = await careService.createInvite(requireActor(), input);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const updatePermissions = useCallback(
    async (linkId: string, permissions: CarePermissions) => {
      const link = await careService.updatePermissions(requireActor(), linkId, permissions);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const updateDetails = useCallback(
    async (linkId: string, details: CareDetailsInput) => {
      const link = await careService.updateDetails(requireActor(), linkId, details);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const revoke = useCallback(
    async (linkId: string) => {
      const link = await careService.revoke(requireActor(), linkId);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const acceptInvite = useCallback(
    async (code: string) => {
      const link = await careService.acceptInvite(requireActor(), code);
      // An account with nothing of its own becomes a caregiver account on the server.
      await refreshUser();
      reload();
      return link;
    },
    [requireActor, reload, refreshUser],
  );

  const declineInvite = useCallback(
    async (code: string) => {
      await careService.declineInvite(requireActor(), code);
      reload();
    },
    [requireActor, reload],
  );

  const leave = useCallback(
    async (linkId: string) => {
      const link = await careService.leave(requireActor(), linkId);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const cancelLeave = useCallback(
    async (linkId: string) => {
      const link = await careService.cancelLeave(requireActor(), linkId);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const approveLeave = useCallback(
    async (linkId: string) => {
      const link = await careService.approveLeave(requireActor(), linkId);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const declineLeave = useCallback(
    async (linkId: string) => {
      const link = await careService.declineLeave(requireActor(), linkId);
      reload();
      return link;
    },
    [requireActor, reload],
  );

  const value = useMemo<CareContextValue>(
    () => ({
      state,
      myCaregivers: state.status === 'ready' ? state.myCaregivers : [],
      peopleICareFor: state.status === 'ready' ? state.peopleICareFor : [],
      actor,
      reload,
      invite,
      updatePermissions,
      updateDetails,
      revoke,
      acceptInvite,
      declineInvite,
      leave,
      cancelLeave,
      approveLeave,
      declineLeave,
    }),
    [
      state,
      actor,
      reload,
      invite,
      updatePermissions,
      updateDetails,
      revoke,
      acceptInvite,
      declineInvite,
      leave,
      cancelLeave,
      approveLeave,
      declineLeave,
    ],
  );

  return <CareContext.Provider value={value}>{children}</CareContext.Provider>;
}

export function useCare(): CareContextValue {
  const context = useContext(CareContext);
  if (!context) throw new Error('useCare must be used inside <CareProvider>.');
  return context;
}

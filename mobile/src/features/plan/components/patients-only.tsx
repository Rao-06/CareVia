import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { EmptyState, GlassButton, GlassHeader, IconButton, Screen } from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';

import { usePlan } from '../context/plan-provider';

/**
 * Plans are for people who take medicines. A caregiver account has no plan
 * (the server refuses its payments too), so it sees this instead of the
 * plans and payment screens. When Carevia has turned plans off, everyone sees
 * that everything is free instead.
 */
export function PatientsOnly({ children }: { children: ReactNode }) {
  const caregiver = isCaregiverAccount(useAuth().session?.user);
  const { plansEnabled } = usePlan();
  if (!caregiver && plansEnabled) return children;
  return (
    <Screen
      header={
        <GlassHeader
          title="Plans"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }>
      <EmptyState
        icon={plansEnabled ? 'people-outline' : 'gift-outline'}
        title={plansEnabled ? 'Caregiver accounts are free' : 'Everything is free'}
        message={
          plansEnabled
            ? 'Plans and Premium are for the person who takes the medicines. As a caregiver you get their reminders and records without a plan.'
            : 'Carevia is free for everyone right now. Every feature, including prescription reading and call reminders, is ready to use.'
        }
        action={<GlassButton title="Back" variant="secondary" onPress={() => router.back()} />}
      />
    </Screen>
  );
}

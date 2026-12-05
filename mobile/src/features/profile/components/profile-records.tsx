import { router } from 'expo-router';

import { SettingsList, SettingsRow } from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { useCare } from '@/features/caregivers/context/care-provider';

import { ProfileSection } from './profile-section';

/** "Care and history": caregivers, medication history and reports. */
export function CareAndHistorySection() {
  const { session } = useAuth();
  const { state, myCaregivers, peopleICareFor } = useCare();
  if (isCaregiverAccount(session?.user)) {
    const n = peopleICareFor.length;
    return (
      <ProfileSection icon="people-outline" title="Caring">
        <SettingsList>
          <SettingsRow
            icon="people-outline"
            label="People I care for"
            description={
              state.status !== 'ready'
                ? 'The people you help'
                : n
                  ? `${n} ${n === 1 ? 'person' : 'people'}`
                  : 'Nobody yet: enter an invitation code'
            }
            onPress={() => router.push('/caregivers')}
          />
        </SettingsList>
      </ProfileSection>
    );
  }
  const connected = myCaregivers.filter((l) => l.status === 'active').length;
  const invited = myCaregivers.filter((l) => l.status === 'pending').length;
  const caregiverLine =
    state.status !== 'ready'
      ? 'Who can help with your medicines'
      : connected || invited
        ? [connected ? `${connected} connected` : null, invited ? `${invited} invited` : null]
            .filter(Boolean)
            .join(' · ')
        : 'No caregivers yet';

  return (
    <ProfileSection icon="people-outline" title="Care and history">
      <SettingsList>
        <SettingsRow
          icon="people-outline"
          label="Caregivers"
          description={caregiverLine}
          onPress={() => router.push('/caregivers')}
        />
        <SettingsRow
          icon="time-outline"
          label="Medication history"
          description="Doses taken, skipped and missed"
          onPress={() => router.push('/history')}
        />
        <SettingsRow
          icon="document-text-outline"
          label="Reports"
          description="Make a report of your records for any dates"
          onPress={() => router.push('/reports')}
        />
      </SettingsList>
    </ProfileSection>
  );
}

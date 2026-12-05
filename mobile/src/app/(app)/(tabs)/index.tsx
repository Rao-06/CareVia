import { isCaregiverAccount } from '@/features/auth/types';
import { useAuth } from '@/features/auth/context/auth-provider';
import { CaregiverHomeScreen } from '@/features/caregivers/screens/caregiver-home-screen';
import { DashboardScreen } from '@/features/dashboard/screens/dashboard-screen';

/** Home: a patient's own day, or, for a caregiver account, the people they care for. */
export default function HomeTab() {
  const { session } = useAuth();
  return isCaregiverAccount(session?.user) ? <CaregiverHomeScreen /> : <DashboardScreen />;
}

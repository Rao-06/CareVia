import { Tabs } from 'expo-router/js-tabs';

import { CareviaTabBar } from '@/components/navigation/carevia-tab-bar';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { useScanAction } from '@/features/prescriptions/components/scan-action';

/**
 * Bottom navigation: Home · Medicines · [Scan] · History · Profile.
 * The centre Scan button is an action (it opens the scanner sheet), not a tab.
 */
export default function TabsLayout() {
  const { openScan } = useScanAction();
  const caregiverOnly = isCaregiverAccount(useAuth().session?.user);

  return (
    <Tabs
      tabBar={(props) => <CareviaTabBar {...props} onScan={openScan} caregiverOnly={caregiverOnly} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="medicines" options={{ title: 'Medicines' }} />
      <Tabs.Screen name="history" options={{ title: 'History' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

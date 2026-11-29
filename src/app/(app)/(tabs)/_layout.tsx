import { Tabs } from 'expo-router/js-tabs';

import { CareviaTabBar } from '@/components/navigation/carevia-tab-bar';
import { useScanAction } from '@/features/prescriptions/components/scan-action';

/**
 * Bottom navigation: Home · Medicines · [Scan] · History · Profile.
 * The centre Scan button is an action (it opens the scanner sheet), not a tab.
 */
export default function TabsLayout() {
  const { openScan } = useScanAction();

  return (
    <Tabs
      tabBar={(props) => <CareviaTabBar {...props} onScan={openScan} />}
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

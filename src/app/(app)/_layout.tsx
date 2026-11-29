import { Stack } from 'expo-router';

import { CareProvider } from '@/features/caregivers/context/care-provider';
import { MedicinesProvider } from '@/features/medicines/context/medicines-provider';
import { ScanActionProvider } from '@/features/prescriptions/components/scan-action';
import { PrescriptionsProvider } from '@/features/prescriptions/context/prescriptions-provider';
import { ProfileProvider } from '@/features/profile/context/profile-provider';
import { RemindersProvider } from '@/features/reminders/context/reminders-provider';
import { SchedulesProvider } from '@/features/schedules/context/schedules-provider';
import { colors } from '@/theme';

// A failing screen shows a friendly "Try again" screen instead of a blank app.
export { AppErrorScreen as ErrorBoundary } from '@/components/app-error-screen';

/**
 * Signed-in area. The profile, medicine, prescription, schedule, reminder and caregiver providers live here
 * so their data is loaded once, shared by every screen (dashboard, tabs,
 * detail screens) and discarded on sign-out. Edit and detail screens are
 * pushed on top of the tabs, so the tab bar hides while they are open.
 */
export default function AppLayout() {
  return (
    <ProfileProvider>
      <MedicinesProvider>
        <PrescriptionsProvider>
          <SchedulesProvider>
            <RemindersProvider>
              <CareProvider>
                <ScanActionProvider>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      animation: 'slide_from_right',
                      contentStyle: { backgroundColor: colors.background },
                    }}>
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="edit-profile" />
                    <Stack.Screen name="medicine/new" />
                    <Stack.Screen name="medicine/[id]/index" />
                    <Stack.Screen name="medicine/[id]/edit" />
                    <Stack.Screen name="medicine/[id]/schedule" />
                    <Stack.Screen name="prescriptions" />
                    <Stack.Screen name="prescription/new" />
                    <Stack.Screen name="prescription/[id]/index" />
                    <Stack.Screen name="prescription/[id]/review" />
                    <Stack.Screen name="prescription/[id]/add-medicine" />
                    <Stack.Screen name="reminders" />
                    <Stack.Screen name="caregivers/index" />
                    <Stack.Screen name="caregivers/invite" />
                    <Stack.Screen name="caregivers/join" />
                    <Stack.Screen name="caregivers/[id]" />
                    <Stack.Screen name="caring/[id]" />
                  </Stack>
                </ScanActionProvider>
              </CareProvider>
            </RemindersProvider>
          </SchedulesProvider>
        </PrescriptionsProvider>
      </MedicinesProvider>
    </ProfileProvider>
  );
}

import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';

import { BrandSplash } from '@/components/brand/brand-splash';
import { AuthProvider, useAuth } from '@/features/auth/context/auth-provider';
import { callFromNotificationData } from '@/features/call-reminder/logic/call-reminder';
import { openCallScreen } from '@/features/call-reminder/logic/open-call-screen';
import { toReminderDoseAction } from '@/features/reminders/logic/reminder-actions';
import {
  cancelAllReminders,
  configureForegroundPresentation,
} from '@/features/reminders/services/notification-scheduler';
import { queueReminderAction } from '@/features/reminders/services/reminder-action-queue';
import { colors, getNavigationTheme } from '@/theme';

// A screen that fails to display shows a friendly "Try again" screen instead of a blank app.
export { AppErrorScreen as ErrorBoundary } from '@/components/app-error-screen';

// Keep the splash screen up until the Carevia fonts are ready.
SplashScreen.preventAutoHideAsync();
// Show medicine reminders even while Carevia is open.
configureForegroundPresentation();

const navigationTheme = getNavigationTheme();

/**
 * Root layout: loads fonts, provides the auth session and theme, and splits
 * the app into two protected areas:
 * - (auth): welcome, login, register, forgot password — signed-out only.
 * - (app):  dashboard tabs and profile — signed-in only.
 * Expo Router redirects automatically when the session changes.
 */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // If fonts fail to load, continue with system fonts rather than blocking the app.
  if (!fontsLoaded && !fontError) return null;

  return (
    <AuthProvider>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="dark" />
        <RootNavigator />
      </ThemeProvider>
    </AuthProvider>
  );
}

/**
 * Tapping a reminder opens Carevia's Home screen, or the simulated call screen
 * for a Premium demo call reminder. Its Taken / Skip buttons open Home and
 * record the dose. Waits until the saved sign-in has been checked (signed
 * out, the Welcome screen shows instead).
 */
function useReminderTapNavigation(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data;
      if (!response || !data) return;
      // Taken / Skip: the reminders provider records it; Home shows the result.
      const doseAction = toReminderDoseAction(response.notification.request.identifier, response.actionIdentifier, data);
      const call = doseAction ? null : callFromNotificationData(data);
      if (doseAction) {
        queueReminderAction(doseAction);
        router.navigate('/');
      } else if (call) openCallScreen(call.doseTime);
      else if (data.url === '/') router.navigate('/');
      else return;
      Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [ready]);
}

function RootNavigator() {
  const { isSignedIn, restoring } = useAuth();
  useReminderTapNavigation(isSignedIn && !restoring);

  // The native splash hides once fonts are ready; while a saved sign-in is
  // still being checked, Carevia's branded splash (logo, tagline, loader) shows.
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  // Signed out (including a fresh start, when preview data is gone): remove
  // every reminder Carevia scheduled, so none refer to data that no longer exists.
  useEffect(() => {
    if (!isSignedIn && !restoring) cancelAllReminders().catch(() => undefined);
  }, [isSignedIn, restoring]);

  if (restoring) return <BrandSplash />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Protected guard={isSignedIn} redirectTo="/welcome">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

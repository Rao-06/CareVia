import Ionicons from '@expo/vector-icons/Ionicons';
import type { ErrorBoundaryProps } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, GlassButton } from '@/components/ui';
import { spacing, useAppTheme } from '@/theme';

/**
 * Shown instead of a blank or frozen app when a screen fails to display.
 * Exported as Expo Router's ErrorBoundary from the root and signed-in
 * layouts. It never shows technical details or patient data to the patient;
 * the error text is only shown in development builds. Saved data is not
 * affected, and "Try again" re-opens the screen.
 */
export function AppErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useAppTheme();

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
      accessibilityLiveRegion="polite">
      <View style={[styles.icon, { backgroundColor: colors.warningSoft }]}>
        <Ionicons name="alert-circle-outline" size={44} color={colors.warning} />
      </View>
      <AppText variant="title" color="primaryDeep" align="center" accessibilityRole="header">
        Something went wrong
      </AppText>
      <AppText align="center" color="textSecondary">
        This screen could not be shown. Your medicines and records are safe. Please try again.
      </AppText>
      <GlassButton title="Try again" onPress={retry} />
      {__DEV__ ? (
        <AppText variant="caption" color="danger" selectable>
          {error.message}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
  },
  icon: {
    alignSelf: 'center',
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

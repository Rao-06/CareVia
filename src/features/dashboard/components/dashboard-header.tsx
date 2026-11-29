import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Avatar, IconButton } from '@/components/ui';
import { spacing } from '@/theme';
import { formatDayHeading, greetingFor } from '@/utils/date';

export interface DashboardHeaderProps {
  firstName: string;
  fullName: string;
  avatarUri: string | null;
  now: Date;
  onOpenNotifications: () => void;
}

/** Greeting, today's date, profile avatar (opens Profile) and notifications. */
export function DashboardHeader({ firstName, fullName, avatarUri, now, onOpenNotifications }: DashboardHeaderProps) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open your profile"
        onPress={() => router.navigate('/profile')}>
        <Avatar name={fullName} uri={avatarUri} size={48} />
      </Pressable>
      <View style={styles.text}>
        <AppText variant="caption" color="textSecondary">
          {formatDayHeading(now)}
        </AppText>
        <AppText variant="title" color="primaryDeep" numberOfLines={2} style={styles.greeting}>
          {greetingFor(now)}
          {firstName ? `, ${firstName}` : ''}
        </AppText>
      </View>
      <IconButton icon="notifications-outline" accessibilityLabel="Reminders" onPress={onOpenNotifications} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  text: {
    flex: 1,
  },
  greeting: {
    fontSize: 22,
    lineHeight: 28,
  },
});

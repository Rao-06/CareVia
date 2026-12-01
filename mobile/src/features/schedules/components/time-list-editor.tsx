import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassButton, ICON_SIZE } from '@/components/ui';
import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';
import { formatTimeOfDay, normaliseTimes } from '@/utils/time';

import { MAX_TIMES_PER_DAY } from '../constants';

export interface TimeListEditorProps {
  times: string[];
  onChange: (times: string[]) => void;
  /** Opens the time picker (from useTimePicker). */
  pickTime: (title: string, initial: string, onPick: (time: string) => void) => void;
  error?: string | null;
}

/** List of dose times. Tap a time to change it; the × button removes it. */
export function TimeListEditor({ times, onChange, pickTime, error }: TimeListEditorProps) {
  const { colors } = useAppTheme();
  const atLimit = times.length >= MAX_TIMES_PER_DAY;

  const replaceAt = (index: number, time: string) =>
    onChange(normaliseTimes(times.map((t, i) => (i === index ? time : t))));

  return (
    <View style={styles.container}>
      <AppText variant="label">Times of day *</AppText>
      {times.length === 0 ? (
        <AppText color="textSecondary">No times added yet.</AppText>
      ) : (
        times.map((time, index) => (
          <View
            key={time}
            style={[
              styles.row,
              {
                backgroundColor: colors.glassSurfaceStrong,
                borderColor: colors.border,
              },
            ]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${formatTimeOfDay(time)}. Tap to change`}
              onPress={() => pickTime('Change time', time, (t) => replaceAt(index, t))}
              style={styles.timeButton}>
              <Ionicons name="time-outline" size={ICON_SIZE.md} color={colors.primary} />
              <AppText variant="bodyStrong">{formatTimeOfDay(time)}</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${formatTimeOfDay(time)}`}
              onPress={() => onChange(times.filter((_, i) => i !== index))}
              style={styles.remove}>
              <Ionicons name="close-circle" size={ICON_SIZE.lg} color={colors.textSecondary} />
            </Pressable>
          </View>
        ))
      )}
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      <GlassButton
        size="sm"
        title={atLimit ? `Up to ${MAX_TIMES_PER_DAY} times a day` : 'Add a time'}
        variant="outline"
        disabled={atLimit}
        icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.primary} />}
        onPress={() =>
          pickTime('Add a time', times[times.length - 1] ?? '08:00', (t) => onChange(normaliseTimes([...times, t])))
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  row: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingLeft: spacing.lg,
  },
  timeButton: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  remove: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

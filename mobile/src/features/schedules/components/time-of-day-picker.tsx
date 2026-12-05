import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ICON_SIZE } from '@/components/ui';
import { MIN_TOUCH_TARGET, radius, spacing, useAppTheme } from '@/theme';
import { formatTimeOfDay, normaliseTimes } from '@/utils/time';

import { MAX_TIMES_PER_DAY } from '../constants';
import { groupByPeriod, periodRange, replaceTime, toggleTime } from '../logic/time-of-day';

export interface TimeOfDayPickerProps {
  times: string[];
  onChange: (times: string[]) => void;
  /** Opens the time picker (from useTimePicker). */
  pickTime: (title: string, initial: string, onPick: (time: string) => void) => void;
  error?: string | null;
}

/**
 * Dose times by part of the day (Morning, Afternoon, Evening, Night).
 *
 * - Tap a suggested time to add it; tap it again to remove it.
 * - "Other time" adds any time; it is filed under the right part of the day.
 * - A time that is not a suggestion shows as its own chip: tap to change it,
 *   or use its × to remove it.
 *
 * Several times and several parts of the day can be chosen. Suggestions come
 * from DAY_PERIODS and are never chosen for the patient.
 */
export function TimeOfDayPicker({ times, onChange, pickTime, error }: TimeOfDayPickerProps) {
  const { colors } = useAppTheme();
  const atLimit = times.length >= MAX_TIMES_PER_DAY;

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <AppText variant="label">Times of day *</AppText>
        <AppText variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
          {times.length} of {MAX_TIMES_PER_DAY} chosen
        </AppText>
      </View>
      <AppText variant="caption" color="textSecondary">
        Tap the times on your prescription. You can pick times in more than one part of the day.
      </AppText>

      {groupByPeriod(times).map(({ period, times: chosen }) => {
        const custom = chosen.filter((t) => !period.presets.includes(t));
        return (
          <View
            key={period.key}
            style={[styles.period, { borderColor: colors.border, backgroundColor: colors.glassSurfaceStrong }]}>
            <View style={styles.periodHeader}>
              <Ionicons name={period.icon} size={ICON_SIZE.md} color={colors.primary} />
              <AppText variant="bodyStrong" style={styles.flex} accessibilityRole="header">
                {period.label}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {periodRange(period.key)}
              </AppText>
            </View>

            <View style={styles.chips}>
              {period.presets.map((time) => {
                const selected = chosen.includes(time);
                const disabled = !selected && atLimit;
                return (
                  <Pressable
                    key={time}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected, disabled }}
                    accessibilityLabel={`${period.label}, ${formatTimeOfDay(time)}`}
                    disabled={disabled}
                    onPress={() => onChange(toggleTime(times, time, MAX_TIMES_PER_DAY))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.primary : colors.surface,
                        borderColor: selected ? colors.primary : error ? colors.danger : colors.border,
                        opacity: disabled ? 0.5 : 1,
                      },
                    ]}>
                    {selected ? <Ionicons name="checkmark" size={ICON_SIZE.sm} color={colors.onPrimary} /> : null}
                    <AppText variant="label" style={{ color: selected ? colors.onPrimary : colors.text }}>
                      {formatTimeOfDay(time)}
                    </AppText>
                  </Pressable>
                );
              })}

              {custom.map((time) => (
                <View key={time} style={[styles.chip, styles.customChip, { backgroundColor: colors.primary }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${period.label}, ${formatTimeOfDay(time)}. Tap to change`}
                    onPress={() => pickTime('Change time', time, (t) => onChange(replaceTime(times, time, t)))}
                    style={styles.customTime}>
                    <Ionicons name="time-outline" size={ICON_SIZE.sm} color={colors.onPrimary} />
                    <AppText variant="label" style={{ color: colors.onPrimary }}>
                      {formatTimeOfDay(time)}
                    </AppText>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${formatTimeOfDay(time)}`}
                    hitSlop={8}
                    onPress={() => onChange(times.filter((t) => t !== time))}
                    style={styles.remove}>
                    <Ionicons name="close-circle" size={ICON_SIZE.md} color={colors.onPrimary} />
                  </Pressable>
                </View>
              ))}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Add another ${period.label.toLowerCase()} time`}
                accessibilityState={{ disabled: atLimit }}
                disabled={atLimit}
                onPress={() =>
                  pickTime(`Add a ${period.label.toLowerCase()} time`, period.presets[0] ?? period.from, (t) =>
                    onChange(times.includes(t) ? times : normaliseTimes([...times, t])),
                  )
                }
                style={[
                  styles.chip,
                  styles.otherChip,
                  { borderColor: colors.primary, opacity: atLimit ? 0.5 : 1 },
                ]}>
                <Ionicons name="add" size={ICON_SIZE.sm} color={colors.primary} />
                <AppText variant="label" style={{ color: colors.primary }}>
                  Other time
                </AppText>
              </Pressable>
            </View>
          </View>
        );
      })}

      {atLimit ? (
        <AppText variant="caption" color="textSecondary">
          Up to {MAX_TIMES_PER_DAY} times a day. Remove a time to choose another.
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  period: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  periodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  customChip: {
    paddingRight: 0,
    borderWidth: 0,
  },
  customTime: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  remove: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otherChip: {
    borderStyle: 'dashed',
  },
});

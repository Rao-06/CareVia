import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, ChipGroup, GlassInput } from '@/components/ui';
import { spacing } from '@/theme';
import { formatLongDate } from '@/utils/date';

import { COURSE_LENGTH_PRESETS, MAX_COURSE_DAYS, courseLength, endDateFor, parseCourseDays } from '../utils/course';

const OPTIONS = COURSE_LENGTH_PRESETS.map((n) => ({ value: String(n), label: `${n} days` }));

export interface CourseLengthFieldProps {
  /** Required: the length is counted from here. */
  startDate: string;
  endDate: string | null;
  /** Receives the calculated end date, or null when the number of days is cleared. */
  onChangeEndDate: (endDate: string | null) => void;
}

/**
 * "Number of days" for a course: quick chips or a typed number. Sets the end
 * date for you and shows it, counting the first and last day. The end date
 * can still be chosen directly in its own field.
 */
export function CourseLengthField({ startDate, endDate, onChangeEndDate }: CourseLengthFieldProps) {
  const days = endDate && endDate >= startDate ? courseLength(startDate, endDate) : null;
  const [text, setText] = useState(days ? String(days) : '');
  const [shownDays, setShownDays] = useState(days);

  // Follow changes made elsewhere (a chip, the end date field, a new start date).
  if (days !== shownDays) {
    setShownDays(days);
    setText(days ? String(days) : '');
  }

  const typedInvalid = text.trim() !== '' && parseCourseDays(text) === null;

  return (
    <View style={styles.container}>
      <ChipGroup
        label="Number of days (optional)"
        hint="Sets the end date for you. Or choose any end date below."
        options={OPTIONS}
        value={days !== null && COURSE_LENGTH_PRESETS.some((n) => n === days) ? String(days) : null}
        onChange={(v) => onChangeEndDate(v ? endDateFor(startDate, Number(v)) : null)}
      />
      <GlassInput
        label="Or type the number of days"
        placeholder="For example 21"
        keyboardType="number-pad"
        maxLength={4}
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (t.trim() === '') return;
          const n = parseCourseDays(t);
          if (n !== null) onChangeEndDate(endDateFor(startDate, n));
        }}
        error={typedInvalid ? `Please enter a whole number from 1 to ${MAX_COURSE_DAYS}.` : null}
      />
      {days !== null && endDate ? (
        <AppText variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
          {days} {days === 1 ? 'day' : 'days'}, counting the first and last day · ends {formatLongDate(endDate)}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
});

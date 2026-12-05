import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassCard } from '@/components/ui';
import { fontFamily, getStatusStyle, radius, spacing, useAppTheme } from '@/theme';

import type { PeriodDoses } from '../logic/today-by-period';

/**
 * Today in four parts (Morning, Afternoon, Evening, Night): how many doses
 * each part has, one dot per dose coloured by its status, and how many are taken.
 */
export function TodayByPeriodCard({ periods }: { periods: PeriodDoses[] }) {
  const { colors } = useAppTheme();
  return (
    <GlassCard style={styles.card}>
      <AppText variant="heading">Today by time of day</AppText>
      <View style={styles.row}>
        {periods.map(({ period, doses, taken }) => {
          const empty = doses.length === 0;
          const done = !empty && taken === doses.length;
          return (
            <View
              key={period.key}
              accessible
              accessibilityLabel={`${period.label}: ${
                empty ? 'no doses' : `${taken} of ${doses.length} ${doses.length === 1 ? 'dose' : 'doses'} taken`
              }`}
              style={[
                styles.cell,
                {
                  backgroundColor: done ? colors.successSoft : empty ? colors.surfaceMuted : colors.primarySoft,
                  borderColor: done ? colors.successAccent : 'transparent',
                },
              ]}>
              <Ionicons name={done ? 'checkmark-circle' : period.icon} size={22} color={done ? colors.success : empty ? colors.textPlaceholder : colors.primary} />
              <AppText variant="label" color={empty ? 'textSecondary' : 'primaryDeep'} numberOfLines={1} adjustsFontSizeToFit>
                {period.label}
              </AppText>
              <AppText style={[styles.count, { color: empty ? colors.textPlaceholder : colors.text }]}>
                {empty ? '–' : `${taken}/${doses.length}`}
              </AppText>
              <View style={styles.dots}>
                {doses.map((d) => (
                  <View key={d.dose.id} style={[styles.dot, { backgroundColor: getStatusStyle(d.status, colors).accent }]} />
                ))}
              </View>
            </View>
          );
        })}
      </View>
      <AppText variant="caption" color="textSecondary">
        Taken out of planned, for each part of the day.
      </AppText>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  cell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1.5,
  },
  count: { fontFamily: fontFamily.bold, fontSize: 20, lineHeight: 26 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, minHeight: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

import { StyleSheet, View } from 'react-native';

import { AppText, GlassCard } from '@/components/ui';
import { fontFamily, getStatusStyle, radius, spacing, useAppTheme, type DoseStatus } from '@/theme';

import type { DailySummary } from '../logic/daily-summary';

const SEGMENTS: DoseStatus[] = ['taken', 'skipped', 'missed', 'due', 'upcoming'];

/**
 * Today at a glance: percentage taken, one bar split by status (so every dose
 * is accounted for), and four compact counts. Upcoming and due doses are never
 * counted as taken or missed.
 */
export function DayProgressCard({ summary }: { summary: DailySummary }) {
  const { colors } = useAppTheme();
  const percent = Math.round(summary.progress * 100);
  const counts: Record<DoseStatus, number> = {
    taken: summary.taken,
    skipped: summary.skipped,
    missed: summary.missed,
    due: summary.due,
    upcoming: summary.upcoming,
  };

  const stats: { label: string; value: number; status: DoseStatus | null }[] = [
    { label: 'Scheduled', value: summary.total, status: null },
    { label: 'Taken', value: summary.taken, status: 'taken' },
    { label: 'Missed', value: summary.missed, status: 'missed' },
    {
      label: 'Upcoming',
      value: summary.upcoming + summary.due,
      status: 'upcoming',
    },
  ];

  return (
    <GlassCard>
      <View style={styles.top}>
        <View style={styles.flex}>
          <AppText variant="heading">Today&apos;s progress</AppText>
          <AppText variant="caption" color="textSecondary">
            {summary.taken} of {summary.total} {summary.total === 1 ? 'dose' : 'doses'} taken
          </AppText>
        </View>
        <AppText style={[styles.percent, { color: colors.primary }]} accessibilityLabel={`${percent} percent taken`}>
          {percent}%
        </AppText>
      </View>

      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${summary.taken} of ${summary.total} doses taken today`}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={[styles.bar, { backgroundColor: colors.primarySoft }]}>
        {SEGMENTS.filter((s) => s !== 'upcoming' && counts[s] > 0).map((s) => (
          <View
            key={s}
            style={{
              flex: counts[s],
              backgroundColor: getStatusStyle(s, colors).accent,
            }}
          />
        ))}
        {summary.upcoming > 0 ? <View style={{ flex: summary.upcoming }} /> : null}
      </View>

      <View style={styles.stats}>
        {stats.map((s) => {
          const style = s.status ? getStatusStyle(s.status, colors) : null;
          return (
            <View
              key={s.label}
              style={[
                styles.stat,
                {
                  backgroundColor: style ? style.background : colors.surfaceMuted,
                },
              ]}
              accessible
              accessibilityLabel={`${s.label}: ${s.value}`}>
              <AppText style={[styles.statValue, { color: style ? style.foreground : colors.primaryDeep }]}>
                {s.value}
              </AppText>
              <AppText variant="caption" color="textSecondary" numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {s.label}
              </AppText>
            </View>
          );
        })}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  percent: {
    fontFamily: fontFamily.extraBold,
    fontSize: 30,
    lineHeight: 36,
  },
  bar: {
    height: 10,
    borderRadius: radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  stat: {
    flexGrow: 1,
    flexBasis: 68,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
  },
  statValue: {
    fontFamily: fontFamily.bold,
    fontSize: 22,
    lineHeight: 28,
  },
});

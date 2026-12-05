import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassCard } from '@/components/ui';
import { fontFamily, getStatusStyle, radius, spacing, useAppTheme, type DoseStatus } from '@/theme';
import { formatLongDate } from '@/utils/date';

import type { WeekDay, WeekSummary } from '../logic/weekly-adherence';

const CHART_HEIGHT = 120;
/** Bottom to top: what was taken sits on the baseline. */
const STACK: ('taken' | 'skipped' | 'missed' | 'due')[] = ['taken', 'skipped', 'missed', 'due'];
const LEGEND: DoseStatus[] = ['taken', 'skipped', 'missed'];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function describeDay(d: WeekDay): string {
  const total = d.counted + d.due;
  if (total === 0) return 'Nothing planned';
  const parts = [`${d.taken} taken`];
  if (d.skipped) parts.push(`${d.skipped} skipped`);
  if (d.missed) parts.push(`${d.missed} missed`);
  if (d.due) parts.push(`${d.due} due now`);
  return `${parts.join(', ')} of ${plural(total, 'dose')}`;
}

/**
 * The last seven days as a stacked bar per day (taken, skipped, missed, and
 * today's doses still due), with the share taken. Tap a day for its counts.
 */
/** `readOnly` (sample preview): no link to the real history. */
export function WeekChartCard({ week, readOnly = false }: { week: WeekSummary; readOnly?: boolean }) {
  const { colors } = useAppTheme();
  const [selected, setSelected] = useState(week.days.length - 1);
  const max = Math.max(1, ...week.days.map((d) => d.counted + d.due));
  const percent = week.takenShare === null ? null : Math.round(week.takenShare * 100);
  const chosen = week.days[selected] ?? week.days[week.days.length - 1];

  return (
    <GlassCard style={styles.card}>
      <View style={styles.top}>
        <View style={styles.flex}>
          <AppText variant="heading">Last 7 days</AppText>
          <AppText variant="caption" color="textSecondary">
            {week.counted === 0 ? 'No doses to count yet' : `${week.taken} of ${plural(week.counted, 'dose')} taken`}
          </AppText>
        </View>
        {percent !== null ? (
          <View style={styles.percentBox}>
            <AppText style={[styles.percent, { color: colors.primary }]}>{percent}%</AppText>
            <AppText variant="caption" color="textSecondary">
              taken
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.chart}>
        {week.days.map((d, i) => {
          const total = d.counted + d.due;
          const active = i === selected;
          return (
            <Pressable
              key={d.day}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${d.isToday ? 'Today' : formatLongDate(d.day)}: ${describeDay(d)}`}
              onPress={() => setSelected(i)}
              style={styles.column}>
              <View style={[styles.track, active && { backgroundColor: colors.primarySoft }]}>
                {total === 0 ? (
                  <View style={[styles.empty, { backgroundColor: colors.border }]} />
                ) : (
                  <View style={[styles.stack, { height: Math.max(6, (total / max) * (CHART_HEIGHT - spacing.sm)) }]}>
                    {[...STACK].reverse().map((s) =>
                      d[s] > 0 ? (
                        <View
                          key={s}
                          style={{
                            flex: d[s],
                            backgroundColor: getStatusStyle(s, colors).accent,
                            borderRadius: 4,
                          }}
                        />
                      ) : null,
                    )}
                  </View>
                )}
              </View>
              <AppText
                variant="label"
                numberOfLines={1}
                color={d.isToday || active ? 'primaryDeep' : 'textSecondary'}
                style={d.isToday ? styles.todayLabel : undefined}>
                {d.isToday ? 'Today' : d.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.detail, { backgroundColor: colors.surfaceMuted }]}>
        <AppText variant="bodyStrong">{chosen.isToday ? 'Today' : formatLongDate(chosen.day)}</AppText>
        <AppText variant="caption" color="textSecondary">
          {describeDay(chosen)}
        </AppText>
      </View>

      <View style={styles.footer}>
        <View style={styles.legend}>
          {LEGEND.map((s) => {
            const st = getStatusStyle(s, colors);
            return (
              <View key={s} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: st.accent }]} />
                <AppText variant="caption" color="textSecondary">
                  {st.label}
                </AppText>
              </View>
            );
          })}
        </View>
        {readOnly ? null : (
          <Pressable accessibilityRole="link" onPress={() => router.push('/history')} hitSlop={12}>
            <AppText variant="label" color="primary">
              Full history
            </AppText>
          </Pressable>
        )}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  percentBox: { alignItems: 'flex-end' },
  percent: { fontFamily: fontFamily.bold, fontSize: 28, lineHeight: 32 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  column: { flex: 1, alignItems: 'center', gap: spacing.xs },
  track: {
    height: CHART_HEIGHT,
    alignSelf: 'stretch',
    justifyContent: 'flex-end',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingTop: spacing.sm,
  },
  stack: { width: 18, gap: 2 },
  empty: { width: 18, height: 3, borderRadius: 2 },
  todayLabel: { fontFamily: fontFamily.bold },
  detail: { borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, flex: 1 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});

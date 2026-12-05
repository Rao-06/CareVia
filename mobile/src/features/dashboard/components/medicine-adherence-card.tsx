import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassCard } from '@/components/ui';
import type { MedicineBreakdown } from '@/features/history/types';
import { radius, spacing, useAppTheme } from '@/theme';

/** How many medicines show before "Full history". */
const MAX_ROWS = 5;

/**
 * One bar per medicine: the share of its doses marked as taken in the last
 * 7 days. Lowest first, so the medicine that needs attention is at the top.
 */
export function MedicineAdherenceCard({ rows, readOnly = false }: { rows: MedicineBreakdown[]; readOnly?: boolean }) {
  const { colors } = useAppTheme();
  const counted = rows
    .filter((r) => r.counted > 0)
    .sort((a, b) => (a.takenShare ?? 0) - (b.takenShare ?? 0) || a.name.localeCompare(b.name));
  if (counted.length === 0) return null;
  const shown = counted.slice(0, MAX_ROWS);

  return (
    <GlassCard style={styles.card}>
      <View style={styles.title}>
        <AppText variant="heading" style={styles.flex}>
          By medicine
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Last 7 days
        </AppText>
      </View>
      {shown.map((r) => {
        const percent = Math.round((r.takenShare ?? 0) * 100);
        const fill = percent >= 80 ? colors.successAccent : percent >= 50 ? colors.warningAccent : colors.dangerAccent;
        return (
          <Pressable
            key={r.medicineId}
            accessibilityRole={readOnly ? undefined : 'button'}
            disabled={readOnly}
            accessibilityLabel={`${r.name}: ${r.taken} of ${r.counted} doses taken, ${percent} percent`}
            onPress={() => router.push({ pathname: '/history', params: { medicine: r.medicineId } })}
            style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}>
            <View style={styles.itemTop}>
              <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                {r.name}
                {r.strength ? ` ${r.strength}` : ''}
              </AppText>
              <AppText variant="label">{percent}%</AppText>
            </View>
            <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
              {percent > 0 ? <View style={[styles.fill, { width: `${percent}%`, backgroundColor: fill }]} /> : null}
            </View>
            <AppText variant="caption" color="textSecondary">
              {r.taken} of {r.counted} taken{r.missed ? ` · ${r.missed} missed` : ''}
              {r.skipped ? ` · ${r.skipped} skipped` : ''}
            </AppText>
          </Pressable>
        );
      })}
      {counted.length > MAX_ROWS && !readOnly ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/history')} hitSlop={12}>
          <AppText variant="label" color="primary">
            See all {counted.length} medicines in history
          </AppText>
        </Pressable>
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  title: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  item: { gap: 6 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  track: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassCard, type IconName } from '@/components/ui';
import { fontFamily, radius, spacing, useAppTheme } from '@/theme';

import type { EndingMedicine, WeekSummary } from '../logic/weekly-adherence';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Three headline numbers under the chart: medicines, streak, and doses missed this week. */
export function WeekStats({ week, medicineCount }: { week: WeekSummary; medicineCount: number }) {
  const { colors } = useAppTheme();
  const tiles: { icon: IconName; value: string; label: string; tint: string; soft: string }[] = [
    { icon: 'medkit-outline', value: String(medicineCount), label: medicineCount === 1 ? 'Medicine' : 'Medicines', tint: colors.primary, soft: colors.primarySoft },
    { icon: 'flame-outline', value: String(week.streak), label: week.streak === 1 ? 'Day streak' : 'Days streak', tint: colors.warning, soft: colors.warningSoft },
    { icon: 'close-circle-outline', value: String(week.missed), label: 'Missed (7 days)', tint: colors.danger, soft: colors.dangerSoft },
  ];
  return (
    <View style={styles.row}>
      {tiles.map((t) => (
        <GlassCard key={t.label} style={styles.tile} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          <View style={[styles.icon, { backgroundColor: t.soft }]}>
            <Ionicons name={t.icon} size={18} color={t.tint} />
          </View>
          <AppText style={[styles.value, { color: colors.text }]}>{t.value}</AppText>
          <AppText variant="caption" color="textSecondary" numberOfLines={2}>
            {t.label}
          </AppText>
        </GlassCard>
      ))}
    </View>
  );
}

/** Courses that end within the week, so the patient can ask for a refill or new prescription in time. */
/** `readOnly` (sample preview): rows do not open a medicine. */
export function EndingSoonCard({ items, readOnly = false }: { items: EndingMedicine[]; readOnly?: boolean }) {
  const { colors } = useAppTheme();
  if (items.length === 0) return null;
  return (
    <GlassCard style={styles.ending}>
      <View style={styles.endingTitle}>
        <Ionicons name="hourglass-outline" size={20} color={colors.warning} />
        <AppText variant="heading" style={styles.flex}>
          Ending soon
        </AppText>
      </View>
      {items.map(({ medicine, daysLeft }) => (
        <Pressable
          key={medicine.id}
          accessibilityRole={readOnly ? undefined : 'button'}
          disabled={readOnly}
          onPress={() => router.push({ pathname: '/medicine/[id]', params: { id: medicine.id } })}
          style={({ pressed }) => [styles.endingRow, { borderTopColor: colors.border }, pressed && { opacity: 0.7 }]}>
          <AppText variant="bodyStrong" style={styles.flex} numberOfLines={1}>
            {medicine.name}
            {medicine.strength ? ` ${medicine.strength}` : ''}
          </AppText>
          <View style={[styles.pill, { backgroundColor: daysLeft <= 1 ? colors.warningSoft : colors.surfaceMuted }]}>
            <AppText variant="label" color={daysLeft <= 1 ? 'warning' : 'textSecondary'}>
              {daysLeft === 0 ? 'Last day today' : daysLeft === 1 ? 'Ends tomorrow' : `${plural(daysLeft, 'day')} left`}
            </AppText>
          </View>
        </Pressable>
      ))}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, gap: spacing.xs, padding: spacing.md },
  icon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  value: { fontFamily: fontFamily.bold, fontSize: 24, lineHeight: 30 },
  ending: { gap: spacing.xs },
  endingTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  endingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
});

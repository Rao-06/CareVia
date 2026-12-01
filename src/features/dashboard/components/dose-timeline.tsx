import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  BottomSheet,
  GlassCard,
  ICON_SIZE,
  type IconName,
  InfoRow,
  SectionHeader,
  StatusBadge,
} from '@/components/ui';
import { getStatusStyle, radius, spacing, useAppTheme } from '@/theme';
import { formatTime } from '@/utils/date';

import type { DoseWithStatus } from '../logic/daily-summary';

import { DoseActions } from './dose-actions';

const PERIODS: {
  key: string;
  label: string;
  icon: IconName;
  from: number;
  to: number;
}[] = [
  {
    key: 'morning',
    label: 'Morning',
    icon: 'partly-sunny-outline',
    from: 5,
    to: 12,
  },
  {
    key: 'afternoon',
    label: 'Afternoon',
    icon: 'sunny-outline',
    from: 12,
    to: 17,
  },
  {
    key: 'evening',
    label: 'Evening',
    icon: 'cloudy-night-outline',
    from: 17,
    to: 21,
  },
  { key: 'night', label: 'Night', icon: 'moon-outline', from: 21, to: 29 },
];

function periodOf(date: Date) {
  const h = date.getHours() < 5 ? date.getHours() + 24 : date.getHours();
  return PERIODS.find((p) => h >= p.from && h < p.to) ?? PERIODS[3];
}

export interface DoseTimelineProps {
  schedule: DoseWithStatus[];
  /** Sample data cannot be marked. */
  readOnly?: boolean;
}

/**
 * Today's doses in time order, grouped into Morning / Afternoon / Evening /
 * Night. Each dose shows its time, medicine and status. Tapping a dose opens
 * a sheet with its details and the Taken / Skip / Undo actions.
 */
export function DoseTimeline({ schedule, readOnly = false }: DoseTimelineProps) {
  const { colors } = useAppTheme();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = schedule.find((d) => d.dose.id === openId) ?? null;

  const groups = PERIODS.map((p) => ({
    period: p,
    items: schedule.filter((d) => periodOf(new Date(d.dose.scheduledAt)).key === p.key),
  })).filter((g) => g.items.length > 0);

  return (
    <GlassCard style={styles.card}>
      <SectionHeader title="Today's schedule" actionLabel="History" onAction={() => router.navigate('/history')} />
      {groups.map(({ period, items }) => (
        <View key={period.key} style={styles.group}>
          <View style={styles.groupHead}>
            <Ionicons name={period.icon} size={ICON_SIZE.sm} color={colors.emerald} />
            <AppText variant="label" color="textSecondary">
              {period.label}
            </AppText>
          </View>
          {items.map((item, i) => (
            <TimelineRow
              key={item.dose.id}
              item={item}
              last={i === items.length - 1}
              onPress={() => setOpenId(item.dose.id)}
            />
          ))}
        </View>
      ))}
      <AppText variant="caption" color="textSecondary">
        A dose only counts as taken when it is marked. A reminder alone does not.
      </AppText>

      <BottomSheet
        visible={open !== null}
        title={open?.dose.medicineName ?? ''}
        subtitle={
          open
            ? `${formatTime(new Date(open.dose.scheduledAt))} · ${getStatusStyle(open.status, colors).label}`
            : undefined
        }
        onClose={() => setOpenId(null)}>
        {open ? (
          <View style={styles.sheetBody}>
            <InfoRow
              icon="eyedrop-outline"
              label="Amount per dose"
              value={[open.dose.strength, open.dose.doseAmount].filter(Boolean).join(' · ') || null}
            />
            <InfoRow icon="document-text-outline" label="Instructions" value={open.dose.instructions} />
            {readOnly ? (
              <AppText variant="caption" color="textSecondary">
                Sample doses cannot be marked.
              </AppText>
            ) : open.status === 'upcoming' ? (
              <AppText variant="caption" color="textSecondary">
                This dose is not due yet. You can mark it once its time has come.
              </AppText>
            ) : (
              <DoseActions dose={open.dose} status={open.status} />
            )}
          </View>
        ) : null}
      </BottomSheet>
    </GlassCard>
  );
}

function TimelineRow({ item, last, onPress }: { item: DoseWithStatus; last: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  const { dose, status } = item;
  const time = formatTime(new Date(dose.scheduledAt));
  const s = getStatusStyle(status, colors);
  const byCaregiver = dose.record?.recordedBy.role === 'caregiver' ? `by ${dose.record.recordedBy.name}` : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${time}, ${dose.medicineName}${dose.strength ? `, ${dose.strength}` : ''}. ${s.label}${byCaregiver ? `, marked ${byCaregiver}` : ''}.`}
      accessibilityHint="Opens the dose details and actions"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primarySoft }]}>
      <AppText variant="label" style={[styles.time, { color: colors.primaryDeep }]}>
        {time}
      </AppText>
      <View style={styles.rail}>
        <View style={[styles.dot, { backgroundColor: s.accent, borderColor: colors.surface }]} />
        {!last ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
      </View>
      <View style={styles.content}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {dose.medicineName}
        </AppText>
        <View style={styles.meta}>
          <StatusBadge status={status} />
          {dose.strength || dose.doseAmount ? (
            <AppText variant="caption" color="textSecondary" numberOfLines={1} style={styles.flex}>
              {[dose.strength, dose.doseAmount].filter(Boolean).join(' · ')}
            </AppText>
          ) : null}
        </View>
        {byCaregiver ? (
          <AppText variant="caption" color="textSecondary">
            Marked {byCaregiver} (caregiver)
          </AppText>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.lg,
  },
  group: {
    gap: spacing.xs,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
  },
  time: {
    width: 70,
    paddingTop: 2,
  },
  rail: {
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingTop: 6,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  line: {
    flex: 1,
    width: 2,
    marginTop: 4,
    marginBottom: -spacing.sm - 6,
    borderRadius: 1,
  },
  content: {
    flex: 1,
    gap: 6,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  sheetBody: {
    gap: spacing.sm,
  },
});

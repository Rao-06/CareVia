import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, ICON_SIZE, ProgressBar } from '@/components/ui';
import { fontFamily, getStatusStyle, radius, spacing, useAppTheme } from '@/theme';

import type { HistoryCounts } from '../types';
import { formatShare, takenSentence } from '../utils/format';

export interface HistorySummaryCardProps {
  counts: HistoryCounts;
  periodLabel: string;
  onShare: () => void;
}

/** Totals for the chosen period. Wording always says "marked as taken" — Carevia cannot confirm intake. */
export function HistorySummaryCard({ counts, periodLabel, onShare }: HistorySummaryCardProps) {
  const { colors } = useAppTheme();
  const tiles = (['taken', 'skipped', 'missed'] as const).map((status) => ({
    status,
    value: counts[status],
    style: getStatusStyle(status, colors),
  }));

  return (
    <GlassCard>
      <AppText variant="label" color="textSecondary">
        {periodLabel}
      </AppText>
      <View style={styles.headline}>
        {counts.takenShare !== null ? (
          <AppText style={[styles.share, { color: colors.primaryDeep }]}>{formatShare(counts.takenShare)}</AppText>
        ) : null}
        <AppText variant="bodyStrong" style={styles.flex}>
          {takenSentence(counts)}
        </AppText>
      </View>
      {counts.takenShare !== null ? (
        <ProgressBar
          progress={counts.takenShare}
          accessibilityLabel={`${formatShare(counts.takenShare)} of doses marked as taken`}
        />
      ) : null}

      <View style={styles.tiles}>
        {tiles.map(({ status, value, style }) => (
          <View
            key={status}
            style={[styles.tile, { backgroundColor: style.background }]}
            accessible
            accessibilityLabel={`${style.label}: ${value}`}>
            <AppText style={[styles.value, { color: style.foreground }]}>{value}</AppText>
            <AppText variant="label" style={{ color: style.foreground }}>
              {style.label}
            </AppText>
          </View>
        ))}
      </View>

      {counts.due > 0 ? (
        <AppText variant="caption" color="textSecondary">
          {counts.due} {counts.due === 1 ? 'dose is' : 'doses are'} due right now and not counted yet.
        </AppText>
      ) : null}
      <AppText variant="caption" color="textSecondary">
        Only doses marked in Carevia count as taken. A reminder on its own does not.
      </AppText>

      <GlassButton
        title="Share summary"
        variant="secondary"
        icon={<Ionicons name="share-social-outline" size={ICON_SIZE.md} color={colors.primary} />}
        onPress={onShare}
      />
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  headline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  share: {
    fontFamily: fontFamily.extraBold,
    fontSize: 34,
    lineHeight: 42,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  value: {
    fontFamily: fontFamily.bold,
    fontSize: 24,
    lineHeight: 30,
  },
  flex: {
    flex: 1,
  },
});

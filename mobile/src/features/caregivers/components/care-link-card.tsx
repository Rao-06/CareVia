import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Avatar, ICON_SIZE } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import { STATUS_LABELS } from '../constants';
import type { CareLink } from '../types';

export interface CareLinkCardProps {
  link: CareLink;
  /** 'patient' shows the caregiver's name; 'caregiver' shows the patient's name. */
  perspective: 'patient' | 'caregiver';
  onPress: () => void;
}

export function CareLinkCard({ link, perspective, onPress }: CareLinkCardProps) {
  const { colors } = useAppTheme();
  const name = perspective === 'patient' ? link.caregiverName : link.patientName;
  const subtitle =
    perspective === 'patient'
      ? [link.relationship, link.caregiverEmail].filter(Boolean).join(' · ')
      : 'You help with their medicines';
  // Every card shows a status chip, so all cards in a list are the same size.
  const leaveRequested = link.status === 'active' && Boolean(link.leaveRequestedAt);
  const status = leaveRequested
    ? perspective === 'patient'
      ? 'Wants to stop helping'
      : 'Waiting for approval to stop'
    : perspective === 'patient'
      ? STATUS_LABELS[link.status]
      : 'You help them';
  const tone = leaveRequested || link.status === 'pending' ? 'warning' : link.status === 'active' ? 'success' : 'muted';
  const statusColor = tone === 'warning' ? 'warning' : tone === 'success' ? 'success' : 'textSecondary';
  const statusBg =
    tone === 'warning' ? colors.warningSoft : tone === 'success' ? colors.successSoft : colors.surfaceMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${subtitle}. ${status}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.primarySoft : colors.surfaceMuted },
      ]}>
      <Avatar name={name} size={44} />
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {name}
        </AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {subtitle}
        </AppText>
        <View style={[styles.chip, { backgroundColor: statusBg }]}>
          <AppText variant="label" color={statusColor} style={styles.chipText} numberOfLines={1}>
            {status}
          </AppText>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  text: {
    flex: 1,
    gap: 4,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
  },
});

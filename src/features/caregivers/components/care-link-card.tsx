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
  const status = perspective === 'patient' ? STATUS_LABELS[link.status] : null;
  const statusColor = link.status === 'active' ? 'success' : link.status === 'pending' ? 'warning' : 'textSecondary';
  const statusBg =
    link.status === 'active' ? colors.successSoft : link.status === 'pending' ? colors.warningSoft : colors.surfaceMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${subtitle}${status ? `. ${status}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.primarySoft : colors.surfaceMuted },
      ]}>
      <Avatar name={name} size={44} />
      <View style={styles.text}>
        <AppText variant="bodyStrong">{name}</AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={2}>
          {subtitle}
        </AppText>
        {status ? (
          <View style={[styles.chip, { backgroundColor: statusBg }]}>
            <AppText variant="label" color={statusColor} style={styles.chipText}>
              {status}
            </AppText>
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={ICON_SIZE.sm} color={colors.textPlaceholder} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 64,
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

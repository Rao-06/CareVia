import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassCard, GlassModal, ICON_SIZE, InfoRow } from '@/components/ui';
import { medicineFormLabel } from '@/features/medicines/constants';
import type { Medicine } from '@/features/medicines/types';
import { describeSchedule } from '@/features/schedules/logic/describe-schedule';
import type { MedicationSchedule } from '@/features/schedules/types';
import { privateImage } from '@/services/api';
import { radius, spacing, useAppTheme } from '@/theme';
import { formatLongDate } from '@/utils/date';

import type { SharedPrescription } from '../types';

/** The person's medicines as they added them, each with the times they take it. Read-only. */
export function SharedMedicinesCard({
  medicines,
  schedules,
}: {
  medicines: Medicine[];
  schedules: MedicationSchedule[] | null | undefined;
}) {
  const { colors } = useAppTheme();
  const byMedicine = new Map((schedules ?? []).map((s) => [s.medicineId, s]));
  return (
    <GlassCard>
      <AppText variant="heading">Medicines ({medicines.length})</AppText>
      {medicines.length === 0 ? <AppText color="textSecondary">No medicines in their list yet.</AppText> : null}
      {medicines.map((m) => {
        const schedule = byMedicine.get(m.id);
        return (
          <View key={m.id} style={[styles.item, { borderColor: colors.border }]}>
            <AppText variant="bodyStrong">{m.name}</AppText>
            <AppText variant="caption" color="textSecondary">
              {[m.strength, medicineFormLabel(m.form), m.doseAmount].filter(Boolean).join(' · ')}
            </AppText>
            <InfoRow
              icon="alarm-outline"
              label="When"
              value={schedule ? describeSchedule(schedule) : 'No times set yet'}
            />
            {m.instructions ? (
              <InfoRow icon="information-circle-outline" label="Instructions" value={m.instructions} />
            ) : null}
          </View>
        );
      })}
    </GlassCard>
  );
}

/** How many prescriptions show before "Show all". */
const PRESCRIPTIONS_SHOWN = 3;

const prescriptionTitle = (p: SharedPrescription) =>
  p.doctorName ? `Dr. ${p.doctorName.replace(/^dr\.?\s*/i, '')}` : 'Prescription';
const prescriptionDate = (p: SharedPrescription) =>
  p.issuedDate ? `Issued ${formatLongDate(p.issuedDate)}` : `Saved ${formatLongDate(p.createdAt.slice(0, 10))}`;

/**
 * The person's prescriptions as short rows (small photo, doctor, date). Tap
 * one to open it: the whole photo with its details. Read-only.
 */
export function SharedPrescriptionsCard({ prescriptions }: { prescriptions: SharedPrescription[] }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState<SharedPrescription | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? prescriptions : prescriptions.slice(0, PRESCRIPTIONS_SHOWN);

  return (
    <GlassCard>
      <AppText variant="heading">Prescriptions ({prescriptions.length})</AppText>
      {prescriptions.length === 0 ? <AppText color="textSecondary">No prescriptions saved yet.</AppText> : null}
      {shown.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => setOpen(p)}
          accessibilityRole="button"
          accessibilityLabel={`${prescriptionTitle(p)}, ${prescriptionDate(p)}. Open`}
          style={({ pressed }) => [
            styles.row,
            { borderColor: colors.border, backgroundColor: pressed ? colors.primarySoft : 'transparent' },
          ]}>
          <Image
            {...privateImage(p.imageUri)}
            style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}
            contentFit="cover"
            accessibilityIgnoresInvertColors
          />
          <View style={styles.rowText}>
            <AppText variant="bodyStrong" numberOfLines={1}>
              {prescriptionTitle(p)}
            </AppText>
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {prescriptionDate(p)}
            </AppText>
            {p.notes ? (
              <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                {p.notes}
              </AppText>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={ICON_SIZE.md} color={colors.textPlaceholder} />
        </Pressable>
      ))}
      {prescriptions.length > PRESCRIPTIONS_SHOWN ? (
        <GlassButton
          size="sm"
          variant="ghost"
          title={showAll ? 'Show fewer' : `Show all ${prescriptions.length}`}
          onPress={() => setShowAll((v) => !v)}
        />
      ) : null}

      <GlassModal
        visible={open !== null}
        title={open ? prescriptionTitle(open) : 'Prescription'}
        onClose={() => setOpen(null)}>
        {open ? (
          <View style={styles.viewer}>
            <Image
              {...privateImage(open.imageUri)}
              style={[styles.photo, { backgroundColor: colors.surfaceMuted }]}
              contentFit="contain"
              accessibilityLabel="Prescription photo"
            />
            <InfoRow icon="calendar-outline" label="Date" value={prescriptionDate(open)} />
            {open.notes ? <InfoRow icon="document-text-outline" label="Notes" value={open.notes} /> : null}
          </View>
        ) : null}
      </GlassModal>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  item: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  viewer: {
    gap: spacing.sm,
  },
  photo: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
  },
});

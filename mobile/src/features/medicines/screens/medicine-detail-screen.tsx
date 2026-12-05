import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ButtonRow,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  IconButton,
  InfoRow,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { usePrescriptions } from '@/features/prescriptions/context/prescriptions-provider';
import { ScheduleSummaryCard } from '@/features/schedules/components/schedule-summary-card';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { spacing, useAppTheme } from '@/theme';
import { formatLongDate, toIsoDate } from '@/utils/date';

import { CourseChip } from '../components/course-chip';
import { MedicineIcon } from '../components/medicine-icon';
import { medicineFormLabel } from '../constants';
import { useMedicines } from '../context/medicines-provider';
import { medicineCourse } from '../utils/course';

type Dialog = 'none' | 'stop' | 'delete';

export function MedicineDetailScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, getById, setStatus, remove } = useMedicines();
  const { getById: getPrescription } = usePrescriptions();
  const { getForMedicine, removeForMedicine } = useSchedules();
  const medicine = getById(id);
  const [dialog, setDialog] = useState<Dialog>('none');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const header = (
    <GlassHeader
      title="Medicine details"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
      right={
        medicine ? (
          <IconButton
            icon="create-outline"
            accessibilityLabel="Edit medicine"
            onPress={() =>
              router.push({
                pathname: '/medicine/[id]/edit',
                params: { id: medicine.id },
              })
            }
          />
        ) : undefined
      }
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading medicine…" />
      </Screen>
    );
  }

  if (!medicine) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Medicine not found"
          message="This medicine may have been deleted."
          action={<GlassButton title="Back to my medicines" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const stopped = medicine.status === 'stopped';
  const course = medicineCourse(medicine, toIsoDate(new Date()));
  const sourcePrescription = medicine.prescriptionId ? getPrescription(medicine.prescriptionId) : undefined;

  const run = async (action: () => Promise<void>, failure: string) => {
    setActionError(null);
    setBusy(true);
    try {
      await action();
      setDialog('none');
    } catch {
      setActionError(failure);
      setDialog('none');
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = () =>
    run(
      () => setStatus(medicine.id, stopped ? 'active' : 'stopped'),
      'The medicine could not be updated. Please try again.',
    );

  const deleteMedicine = () =>
    run(async () => {
      await remove(medicine.id);
      // A deleted medicine has no planned doses. Its past records are kept.
      await removeForMedicine(medicine.id).catch(() => undefined);
      router.back();
    }, 'The medicine could not be deleted. Please try again.');

  return (
    <Screen header={header}>
      <GlassCard style={styles.summary}>
        <View style={styles.identity}>
          <MedicineIcon form={medicine.form} status={medicine.status} size={56} />
          <View style={styles.flex}>
            <AppText variant="title" color="primaryDeep" style={styles.name}>
              {medicine.name}
            </AppText>
            <AppText color="textSecondary">
              {[medicine.strength, medicineFormLabel(medicine.form)].filter(Boolean).join(' · ')}
            </AppText>
            <View style={styles.chipRow}>
              <CourseChip course={course} />
            </View>
          </View>
        </View>
        {stopped ? <NoticeBanner tone="warning" message="Marked as stopped. Kept here for your records." /> : null}
        {course.phase === 'ended' ? (
          <NoticeBanner
            tone="warning"
            title="The end date has passed"
            message={`This course ended on ${formatLongDate(medicine.endDate!)}. If you have finished it, mark it as stopped below. Carevia does not stop medicines by itself.`}
          />
        ) : null}
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">How to take it</AppText>
        <AppText variant="caption" color="textSecondary">
          As you entered it from your prescription. Carevia does not check or change these details.
        </AppText>
        <InfoRow icon="eyedrop-outline" label="Amount per dose" value={medicine.doseAmount} />
        <InfoRow icon="document-text-outline" label="Instructions" value={medicine.instructions} />
      </GlassCard>

      <ScheduleSummaryCard medicine={medicine} schedule={getForMedicine(medicine.id)} />

      <GlassCard>
        <InfoRow
          icon="time-outline"
          label="Dose history"
          value="See which doses were taken, skipped or missed"
          onPress={() =>
            router.push({
              pathname: '/history',
              params: { medicine: medicine.id },
            })
          }
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">Course</AppText>
        <AppText variant="caption" color="textSecondary">
          The dates you entered. Carevia does not change them.
        </AppText>
        <InfoRow icon="pulse-outline" label="Status" value={stopped ? 'Stopped' : course.detail ?? course.label} />
        <InfoRow
          icon="calendar-outline"
          label="Start date"
          value={medicine.startDate ? formatLongDate(medicine.startDate) : null}
        />
        <InfoRow
          icon="calendar-clear-outline"
          label="End date"
          value={medicine.endDate ? formatLongDate(medicine.endDate) : 'No end date (ongoing)'}
        />
        {course.totalDays ? <InfoRow icon="hourglass-outline" label="Length" value={`${course.totalDays} days`} /> : null}
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">Details</AppText>
        <InfoRow icon="help-buoy-outline" label="What it is for" value={medicine.reason} />
        <InfoRow icon="person-outline" label="Prescribed by" value={medicine.prescribedBy} />
        <InfoRow icon="create-outline" label="Notes" value={medicine.notes} />
        {medicine.prescriptionId ? (
          <InfoRow
            icon="document-text-outline"
            label="Source"
            value={sourcePrescription ? 'Added from a prescription' : 'Added from a prescription (since deleted)'}
            onPress={
              sourcePrescription
                ? () =>
                    router.push({
                      pathname: '/prescription/[id]',
                      params: { id: sourcePrescription.id },
                    })
                : undefined
            }
          />
        ) : null}
      </GlassCard>

      {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}

      <View style={styles.actions}>
        <ButtonRow>
          <GlassButton
            flex
            title="Edit medicine"
            icon={<Ionicons name="create-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={() =>
              router.push({
                pathname: '/medicine/[id]/edit',
                params: { id: medicine.id },
              })
            }
          />
          <GlassButton
            flex
            title={stopped ? 'Taking again' : 'Mark as stopped'}
            accessibilityLabel={stopped ? 'Mark as taking again' : 'Mark as stopped'}
            variant="secondary"
            icon={
              <Ionicons
                name={stopped ? 'play-circle-outline' : 'pause-circle-outline'}
                size={ICON_SIZE.md}
                color={colors.primary}
              />
            }
            onPress={() => (stopped ? toggleStatus() : setDialog('stop'))}
            loading={busy && dialog === 'none'}
          />
        </ButtonRow>
        <GlassButton
          title="Delete medicine"
          variant="dangerGhost"
          icon={<Ionicons name="trash-outline" size={ICON_SIZE.md} color={colors.danger} />}
          onPress={() => setDialog('delete')}
        />
      </View>

      <GlassModal
        visible={dialog === 'stop'}
        title="Mark as stopped?"
        closeLabel="Cancel"
        onClose={() => setDialog('none')}
        actions={<GlassButton title="Mark as stopped" loading={busy} onPress={toggleStatus} />}>
        <AppText>{medicine.name} will move to your Stopped list. You can mark it as taking again at any time.</AppText>
        <NoticeBanner
          tone="warning"
          message="This only updates your list in Carevia. Please talk to your doctor before stopping any medicine."
        />
      </GlassModal>

      <GlassModal
        visible={dialog === 'delete'}
        title="Delete this medicine?"
        closeLabel="Keep it"
        onClose={() => setDialog('none')}
        actions={<GlassButton title="Delete" variant="danger" loading={busy} onPress={deleteMedicine} />}>
        <AppText>
          {medicine.name} will be removed from Carevia completely. If you just stopped taking it, choose &quot;Mark as
          stopped&quot; instead to keep a record.
        </AppText>
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    padding: spacing.xl,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  flex: {
    flex: 1,
  },
  chipRow: {
    marginTop: spacing.xs,
  },
  name: {
    fontSize: 22,
    lineHeight: 30,
  },
  actions: {
    gap: spacing.sm,
  },
});

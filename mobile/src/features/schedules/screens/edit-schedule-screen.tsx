import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  DateField,
  DiscardChangesModal,
  EmptyState,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
  SegmentedControl,
} from '@/components/ui';
import { useTimePicker } from '@/components/ui/time-picker';
import { CourseLengthField } from '@/features/medicines/components/course-length-field';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import type { Medicine } from '@/features/medicines/types';
import { useForm } from '@/hooks/use-form';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { spacing, useAppTheme } from '@/theme';
import { toIsoDate } from '@/utils/date';
import {
  toScheduleInput,
  validateScheduleForm,
  type FrequencyKind,
  type ScheduleFormValues,
} from '@/validation/schedule';

import { IntervalStepper } from '../components/interval-stepper';
import { ScheduleReview } from '../components/schedule-review';
import { TimeOfDayPicker } from '../components/time-of-day-picker';
import { WeekdayPicker } from '../components/weekday-picker';
import { DEFAULT_DUE_WINDOW_MINUTES, DUE_WINDOW_OPTIONS } from '../constants';
import { useSchedules } from '../context/schedules-provider';
import { describeUpcoming } from '../logic/describe-schedule';
import { nextDoseTimes } from '../logic/generate-doses';
import type { MedicationSchedule } from '../types';

const TYPE_OPTIONS = [
  { value: 'fixed', label: 'At set times' },
  { value: 'as_needed', label: 'Only when needed' },
] as const;

const FREQUENCY_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Some days' },
  { value: 'interval', label: 'Every few days' },
] as const;

function toFormValues(schedule: MedicationSchedule | undefined, medicine: Medicine): ScheduleFormValues {
  if (!schedule) {
    return {
      type: 'fixed',
      times: [],
      frequencyKind: 'daily',
      weekdays: [],
      everyDays: 2,
      startDate: medicine.startDate ?? toIsoDate(new Date()),
      endDate: medicine.endDate,
      dueWindowMinutes: DEFAULT_DUE_WINDOW_MINUTES,
    };
  }
  const f = schedule.frequency;
  return {
    type: schedule.type,
    times: schedule.times,
    frequencyKind: f.kind,
    weekdays: f.kind === 'weekdays' ? f.days : [],
    everyDays: f.kind === 'interval' ? f.everyDays : 2,
    startDate: schedule.startDate,
    endDate: schedule.endDate,
    dueWindowMinutes: schedule.dueWindowMinutes,
  };
}

/** Route screen: waits for data, then shows the schedule form for one medicine. */
export function EditScheduleScreen() {
  const { id, fromPrescription } = useLocalSearchParams<{ id: string; fromPrescription?: string }>();
  const medicines = useMedicines();
  const schedules = useSchedules();
  const medicine = medicines.getById(id);

  const header = (
    <GlassHeader
      title="Medicine schedule"
      subtitle={medicine?.name}
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (medicines.state.status === 'loading' || schedules.state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading schedule…" />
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
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }
  return (
    <ScheduleForm
      header={header}
      medicine={medicine}
      existing={schedules.getForMedicine(medicine.id)}
      justAdded={fromPrescription === '1'}
    />
  );
}

function ScheduleForm({
  header,
  medicine,
  existing,
  justAdded,
}: {
  header: ReactNode;
  medicine: Medicine;
  existing: MedicationSchedule | undefined;
  /** Just confirmed from a prescription review: say so, and that this step can wait. */
  justAdded: boolean;
}) {
  const { colors } = useAppTheme();
  const { save, removeForMedicine } = useSchedules();
  const form = useForm({
    initialValues: toFormValues(existing, medicine),
    validate: validateScheduleForm,
  });
  const { values, errors, setValue, touch } = form;
  const timePicker = useTimePicker();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [now] = useState(() => new Date());
  const guard = useUnsavedChangesGuard(form.isDirty && !saving && !done);

  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const fixed = values.type === 'fixed';
  const preview =
    fixed && Object.keys(validateScheduleForm(values)).length === 0
      ? nextDoseTimes({ ...toScheduleInput(values) }, now, 3)
      : [];

  // Step 1: check the form, then show what will be saved.
  const onReview = () => {
    setSaveError(null);
    if (!form.validateAll()) {
      setSaveError('Some details need your attention. Please check the highlighted parts.');
      return;
    }
    setReviewing(true);
  };

  // Step 2: the patient confirmed the summary.
  const onConfirmSave = async () => {
    setSaving(true);
    try {
      await save(medicine.id, toScheduleInput(values));
      setReviewing(false);
      setDone(true);
    } catch {
      setReviewing(false);
      setSaveError('The schedule could not be saved. Please try again.');
      setSaving(false);
    }
  };

  const onRemove = async () => {
    setSaving(true);
    try {
      await removeForMedicine(medicine.id);
      setConfirmRemove(false);
      setDone(true);
    } catch {
      setConfirmRemove(false);
      setSaveError('The schedule could not be removed. Please try again.');
      setSaving(false);
    }
  };

  return (
    <Screen header={header}>
      {justAdded ? (
        <NoticeBanner
          tone="success"
          title={`${medicine.name} is added to your medicines`}
          message="Now choose how often and when you take it. To do this later, tap Cancel."
        />
      ) : null}
      {medicine.instructions ? (
        <NoticeBanner tone="info" title="Your prescription says" message={medicine.instructions} />
      ) : null}
      <NoticeBanner
        tone="info"
        title="Use your prescription"
        message="Choose the times on your prescription, or the times your doctor or pharmacist agreed with you. Carevia does not decide when you should take a medicine."
      />

      <GlassCard>
        <AppText variant="heading">How do you take it?</AppText>
        <SegmentedControl
          accessibilityLabel="Schedule type"
          options={TYPE_OPTIONS}
          value={values.type}
          onChange={(t) => setValue('type', t)}
        />
        {fixed ? (
          <TimeOfDayPicker
            times={values.times}
            onChange={(t) => {
              setValue('times', t);
              touch('times');
            }}
            pickTime={timePicker.open}
            error={errors.times}
          />
        ) : (
          <AppText color="textSecondary">
            Carevia will not plan doses or count missed doses for this medicine. Take it only as your prescription says.
          </AppText>
        )}
      </GlassCard>

      {fixed ? (
        <GlassCard>
          <AppText variant="heading">Which days?</AppText>
          <SegmentedControl
            accessibilityLabel="How often"
            options={FREQUENCY_OPTIONS}
            value={values.frequencyKind}
            onChange={(k: FrequencyKind) => setValue('frequencyKind', k)}
          />
          {values.frequencyKind === 'weekdays' ? (
            <WeekdayPicker
              value={values.weekdays}
              onChange={(d) => {
                setValue('weekdays', d);
                touch('weekdays');
              }}
              error={errors.weekdays}
            />
          ) : null}
          {values.frequencyKind === 'interval' ? (
            <IntervalStepper value={values.everyDays} onChange={(n) => setValue('everyDays', n)} />
          ) : null}
        </GlassCard>
      ) : null}

      <GlassCard>
        <AppText variant="heading">Dates</AppText>
        <DateField
          label="Start date *"
          value={values.startDate}
          onChange={(iso) => {
            setValue('startDate', iso);
            touch('startDate');
          }}
          error={errors.startDate}
        />
        {values.startDate ? (
          <CourseLengthField
            startDate={values.startDate}
            endDate={values.endDate}
            onChangeEndDate={(iso) => {
              setValue('endDate', iso);
              touch('endDate');
            }}
          />
        ) : null}
        <DateField
          label="End date (optional)"
          value={values.endDate}
          onChange={(iso) => {
            setValue('endDate', iso);
            touch('endDate');
          }}
          placeholder="Leave empty if ongoing"
          error={errors.endDate}
        />
        {values.endDate ? (
          <GlassButton
            size="sm"
            align="start"
            title="Clear end date"
            variant="ghost"
            onPress={() => setValue('endDate', null)}
          />
        ) : null}
      </GlassCard>

      {fixed ? (
        <GlassCard>
          <AppText variant="heading">When does a dose count as missed?</AppText>
          <AppText color="textSecondary">
            If you have not marked a dose as taken or skipped this long after its time, Carevia shows it as missed.
          </AppText>
          <SegmentedControl
            accessibilityLabel="Missed after"
            options={DUE_WINDOW_OPTIONS}
            value={String(values.dueWindowMinutes) as (typeof DUE_WINDOW_OPTIONS)[number]['value']}
            onChange={(v) => setValue('dueWindowMinutes', Number(v))}
          />
        </GlassCard>
      ) : null}

      {preview.length > 0 ? (
        <GlassCard>
          <AppText variant="heading">Next doses</AppText>
          {preview.map((at) => (
            <View key={at.toISOString()} style={styles.previewRow}>
              <Ionicons name="calendar-outline" size={ICON_SIZE.sm} color={colors.emerald} />
              <AppText>{describeUpcoming(at, now)}</AppText>
            </View>
          ))}
        </GlassCard>
      ) : null}

      {saveError ? <NoticeBanner tone="danger" title="Not saved" message={saveError} /> : null}

      <View style={styles.actions}>
        <GlassButton
          title="Review and save"
          disabled={saving || (!form.isDirty && existing !== undefined)}
          icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={onReview}
        />
        <GlassButton title="Cancel" variant="ghost" disabled={saving} onPress={() => router.back()} />
        {existing ? (
          <GlassButton
            title="Remove schedule"
            variant="dangerGhost"
            disabled={saving}
            onPress={() => setConfirmRemove(true)}
          />
        ) : null}
      </View>

      {timePicker.modal}

      <GlassModal
        visible={reviewing}
        title="Check your schedule"
        closeLabel="Change something"
        onClose={() => !saving && setReviewing(false)}
        actions={
          <GlassButton
            title="Save schedule"
            loading={saving}
            icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={onConfirmSave}
          />
        }>
        {reviewing ? <ScheduleReview medicineName={medicine.name} input={toScheduleInput(values)} now={now} /> : null}
      </GlassModal>

      <GlassModal
        visible={confirmRemove}
        title="Remove this schedule?"
        closeLabel="Keep it"
        onClose={() => setConfirmRemove(false)}
        actions={<GlassButton title="Remove" variant="danger" loading={saving} onPress={onRemove} />}>
        <AppText>
          {medicine.name} will no longer have planned doses. Doses you already marked as taken or skipped are kept.
        </AppText>
      </GlassModal>

      <DiscardChangesModal
        visible={guard.isAsking}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discardAndLeave}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
});

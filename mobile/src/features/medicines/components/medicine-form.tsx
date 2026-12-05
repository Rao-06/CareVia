import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Checkbox,
  DateField,
  DiscardChangesModal,
  GlassButton,
  GlassCard,
  GlassInput,
  ICON_SIZE,
  SelectField,
  NoticeBanner,
  Screen,
  AppText,
} from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { spacing, useAppTheme } from '@/theme';
import { validateMedicineForm, type MedicineFormValues } from '@/validation/medicine';
import type { FieldErrors } from '@/validation/rules';

import { CourseLengthField } from './course-length-field';
import { MEDICINE_FORM_OPTIONS, MEDICINE_LIMITS } from '../constants';
import type { Medicine, MedicineInput } from '../types';

export const EMPTY_MEDICINE_FORM: MedicineFormValues = {
  name: '',
  strength: '',
  form: null,
  doseAmount: '',
  instructions: '',
  reason: '',
  prescribedBy: '',
  startDate: null,
  endDate: null,
  notes: '',
};

export function medicineToFormValues(m: Medicine): MedicineFormValues {
  return {
    name: m.name,
    strength: m.strength ?? '',
    form: m.form,
    doseAmount: m.doseAmount ?? '',
    instructions: m.instructions ?? '',
    reason: m.reason ?? '',
    prescribedBy: m.prescribedBy ?? '',
    startDate: m.startDate,
    endDate: m.endDate,
    notes: m.notes ?? '',
  };
}

const orNull = (value: string) => (value.trim() ? value.trim() : null);

function toInput(v: MedicineFormValues): MedicineInput {
  return {
    name: v.name.trim(),
    strength: orNull(v.strength),
    // validateAll() guarantees a form was chosen before this is called.
    form: v.form ?? 'other',
    doseAmount: orNull(v.doseAmount),
    instructions: orNull(v.instructions),
    reason: orNull(v.reason),
    prescribedBy: orNull(v.prescribedBy),
    startDate: v.startDate,
    endDate: v.endDate,
    notes: orNull(v.notes),
  };
}

export interface MedicineFormProps<T = Medicine> {
  header: ReactNode;
  initialValues: MedicineFormValues;
  submitLabel: string;
  /** Saves the medicine; throws on failure. */
  onSubmit: (input: MedicineInput) => Promise<T>;
  /** Called once saving succeeded and the screen may close. */
  onSaved: (result: T) => void;
  /** Names of the patient's other active medicines, used to warn about duplicates. */
  otherActiveNames: string[];
  /** Replaces the default "Copy from your prescription" banner. */
  intro?: ReactNode;
  /** Non-blocking "Please check" messages per field (used for uncertain OCR values). */
  fieldWarnings?: FieldErrors<MedicineFormValues>;
  /** When set, the patient must tick this statement before saving. */
  confirmationLabel?: string;
  /** Allow saving prefilled values without edits (confirming OCR results). */
  allowSaveUnchanged?: boolean;
}

/** Shared add/edit medicine form with validation, save state and an unsaved-changes guard. */
export function MedicineForm<T = Medicine>({
  header,
  initialValues,
  submitLabel,
  onSubmit,
  onSaved,
  otherActiveNames,
  intro,
  fieldWarnings = {},
  confirmationLabel,
  allowSaveUnchanged = false,
}: MedicineFormProps<T>) {
  const { colors } = useAppTheme();
  const form = useForm({ initialValues, validate: validateMedicineForm });
  const { values, errors, setValue, touch } = form;
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ result: T } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const guard = useUnsavedChangesGuard(form.isDirty && !saving && !saved);

  // Close only after the "saved" state has rendered, so the guard is already off.
  useEffect(() => {
    if (saved) onSaved(saved.result);
  }, [saved, onSaved]);

  const trimmedName = values.name.trim().toLowerCase();
  const isDuplicate = trimmedName.length > 0 && otherActiveNames.some((n) => n.trim().toLowerCase() === trimmedName);

  const onSave = async () => {
    setSaveError(null);
    setConfirmError(null);
    const valid = form.validateAll();
    if (confirmationLabel && !confirmed) {
      setConfirmError('Please tick this box once you have checked every detail.');
    }
    if (!valid || (confirmationLabel && !confirmed)) {
      setSaveError('Some details need your attention. Please check the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      setSaved({ result: await onSubmit(toInput(values)) });
    } catch {
      setSaveError('The medicine could not be saved. Please try again.');
      setSaving(false);
    }
  };

  return (
    <Screen header={header}>
      {intro ?? (
        <NoticeBanner
          tone="info"
          title="Copy from your prescription"
          message="Enter details exactly as written on your prescription or medicine label. Carevia never suggests doses. If you are unsure, ask your doctor or pharmacist."
        />
      )}

      <GlassCard>
        <AppText variant="heading">Medicine</AppText>
        <GlassInput
          label="Medicine name *"
          placeholder="As written on the box"
          value={values.name}
          onChangeText={(v) => setValue('name', v)}
          onBlur={() => touch('name')}
          error={errors.name}
          warning={fieldWarnings.name}
          hint={isDuplicate ? 'This medicine is already in your list. Check you are not adding it twice.' : undefined}
          maxLength={MEDICINE_LIMITS.name}
          autoCapitalize="words"
        />
        <SelectField
          label="Type of medicine *"
          icon="medical-outline"
          placeholder="Choose the type (tablet, syrup…)"
          options={MEDICINE_FORM_OPTIONS}
          value={values.form}
          onChange={(f) => {
            setValue('form', f);
            touch('form');
          }}
          error={errors.form}
          hint={fieldWarnings.form}
        />
        <GlassInput
          label="Strength (optional)"
          placeholder="e.g. 500 mg"
          hint="As printed on the label."
          value={values.strength}
          onChangeText={(v) => setValue('strength', v)}
          onBlur={() => touch('strength')}
          error={errors.strength}
          warning={fieldWarnings.strength}
          maxLength={MEDICINE_LIMITS.strength}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">How to take it</AppText>
        <AppText variant="caption" color="textSecondary">
          Only fill these in from your prescription. Leave them empty if you are not sure.
        </AppText>
        <GlassInput
          label="Amount per dose (optional)"
          placeholder="e.g. 1 tablet"
          value={values.doseAmount}
          onChangeText={(v) => setValue('doseAmount', v)}
          onBlur={() => touch('doseAmount')}
          error={errors.doseAmount}
          warning={fieldWarnings.doseAmount}
          maxLength={MEDICINE_LIMITS.doseAmount}
        />
        <GlassInput
          label="Instructions (optional)"
          placeholder="e.g. After meals"
          value={values.instructions}
          onChangeText={(v) => setValue('instructions', v)}
          onBlur={() => touch('instructions')}
          error={errors.instructions}
          warning={fieldWarnings.instructions}
          multiline
          maxLength={MEDICINE_LIMITS.instructions}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">More details (optional)</AppText>
        <GlassInput
          label="What it is for"
          placeholder="e.g. Blood pressure"
          value={values.reason}
          onChangeText={(v) => setValue('reason', v)}
          onBlur={() => touch('reason')}
          error={errors.reason}
          maxLength={MEDICINE_LIMITS.reason}
        />
        <GlassInput
          label="Prescribed by"
          placeholder="e.g. Dr. Ahmed"
          value={values.prescribedBy}
          onChangeText={(v) => setValue('prescribedBy', v)}
          onBlur={() => touch('prescribedBy')}
          error={errors.prescribedBy}
          maxLength={MEDICINE_LIMITS.prescribedBy}
          autoCapitalize="words"
        />
        <DateField
          label="Start date"
          value={values.startDate}
          onChange={(iso) => setValue('startDate', iso)}
          placeholder="Choose a start date"
        />
        {values.startDate ? (
          <GlassButton
            size="sm"
            align="start"
            title="Clear start date"
            variant="ghost"
            onPress={() => setValue('startDate', null)}
          />
        ) : null}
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
          label="End date"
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
        <GlassInput
          label="Notes"
          placeholder="Anything you want to remember"
          value={values.notes}
          onChangeText={(v) => setValue('notes', v)}
          onBlur={() => touch('notes')}
          error={errors.notes}
          multiline
          maxLength={MEDICINE_LIMITS.notes}
        />
      </GlassCard>

      {confirmationLabel ? (
        <Checkbox
          label={confirmationLabel}
          checked={confirmed}
          onChange={(value) => {
            setConfirmed(value);
            if (value) setConfirmError(null);
          }}
          error={confirmError}
        />
      ) : null}

      {saveError ? <NoticeBanner tone="danger" title="Not saved" message={saveError} /> : null}

      <View style={styles.actions}>
        <GlassButton
          title={submitLabel}
          loading={saving}
          disabled={!form.isDirty && !allowSaveUnchanged}
          icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={onSave}
        />
        <GlassButton title="Cancel" variant="ghost" disabled={saving} onPress={() => router.back()} />
      </View>

      <DiscardChangesModal
        visible={guard.isAsking}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discardAndLeave}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: spacing.sm,
  },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ChipGroup,
  DateField,
  DiscardChangesModal,
  EmptyState,
  GlassButton,
  GlassHeader,
  GlassInput,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { spacing, useAppTheme } from '@/theme';
import { validateProfileForm, type ProfileFormValues } from '@/validation/profile';

import { AvatarEditor } from '../components/avatar-editor';
import { ProfileSection } from '../components/profile-section';
import { BLOOD_GROUP_OPTIONS, GENDER_OPTIONS, PROFILE_LIMITS } from '../constants';
import { useProfile } from '../context/profile-provider';
import type { PatientProfile, ProfileUpdate } from '../types';

function toFormValues(p: PatientProfile): ProfileFormValues {
  return {
    avatarUri: p.avatarUri,
    fullName: p.fullName,
    email: p.email,
    phone: p.phone,
    dateOfBirth: p.dateOfBirth,
    gender: p.gender,
    address: p.address,
    bloodGroup: p.health.bloodGroup,
    allergies: p.health.allergies,
    notes: p.health.notes,
  };
}

function toUpdate(v: ProfileFormValues): ProfileUpdate {
  return {
    avatarUri: v.avatarUri,
    fullName: v.fullName.trim(),
    email: v.email.trim(),
    phone: v.phone.trim(),
    dateOfBirth: v.dateOfBirth,
    gender: v.gender,
    address: v.address.trim(),
    health: {
      bloodGroup: v.bloodGroup,
      allergies: v.allergies.trim(),
      notes: v.notes.trim(),
    },
  };
}

const header = (
  <GlassHeader
    title="Edit Profile"
    subtitle="Fields marked * are required"
    left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
  />
);

/** Route screen: waits for the profile, then shows the form prefilled with it. */
export function EditProfileScreen() {
  const { state, reload } = useProfile();

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading your profile…" />
      </Screen>
    );
  }
  if (state.status === 'error') {
    return (
      <Screen header={header}>
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Profile not available"
          message={state.message}
          action={<GlassButton title="Try again" onPress={reload} />}
        />
      </Screen>
    );
  }
  return <EditProfileForm profile={state.profile} />;
}

function EditProfileForm({ profile }: { profile: PatientProfile }) {
  const { colors } = useAppTheme();
  const { save } = useProfile();
  const form = useForm({
    initialValues: toFormValues(profile),
    validate: validateProfileForm,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { values, errors, setValue, touch } = form;

  // Ask before leaving with unsaved changes (back button, gesture or Cancel).
  const guard = useUnsavedChangesGuard(form.isDirty && !saving && !saved);

  // Leave only after the "saved" state has rendered, so the guard above is already off.
  useEffect(() => {
    if (saved) router.back();
  }, [saved]);

  const emailChanged = values.email.trim().toLowerCase() !== profile.email.toLowerCase();

  const onSave = async () => {
    setSaveError(null);
    if (!form.validateAll()) {
      setSaveError('Some details need your attention. Please check the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      await save(toUpdate(values));
      setSaved(true);
    } catch {
      setSaveError('Your changes could not be saved. Please try again.');
      setSaving(false);
    }
  };

  return (
    <Screen header={header}>
      <ProfileSection icon="camera-outline" title="Profile photo" description="Optional. Stays on this phone.">
        <AvatarEditor name={values.fullName} uri={values.avatarUri} onChange={(uri) => setValue('avatarUri', uri)} />
      </ProfileSection>

      <ProfileSection icon="person-outline" title="Personal information">
        <GlassInput
          label="Full name *"
          value={values.fullName}
          onChangeText={(v) => setValue('fullName', v)}
          onBlur={() => touch('fullName')}
          error={errors.fullName}
          autoCapitalize="words"
          autoComplete="name"
        />
        <GlassInput
          label="Email address *"
          value={values.email}
          onChangeText={(v) => setValue('email', v)}
          onBlur={() => touch('email')}
          error={errors.email}
          hint={emailChanged ? 'A new email address stays unverified until you confirm it.' : undefined}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
        />
        <GlassInput
          label="Phone number *"
          value={values.phone}
          onChangeText={(v) => setValue('phone', v)}
          onBlur={() => touch('phone')}
          error={errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        <DateField
          label="Date of birth *"
          value={values.dateOfBirth}
          onChange={(iso) => {
            setValue('dateOfBirth', iso);
            touch('dateOfBirth');
          }}
          error={errors.dateOfBirth}
          maximumDate={new Date()}
          initialPickerDate={new Date(1970, 0, 1)}
        />
        <ChipGroup
          label="Gender (optional)"
          options={GENDER_OPTIONS}
          value={values.gender}
          onChange={(g) => setValue('gender', g)}
          hint="Tap again to clear your choice."
        />
        <GlassInput
          label="Address (optional)"
          value={values.address}
          onChangeText={(v) => setValue('address', v)}
          onBlur={() => touch('address')}
          error={errors.address}
          multiline
          maxLength={PROFILE_LIMITS.address}
          autoComplete="street-address"
        />
      </ProfileSection>

      <ProfileSection
        icon="heart-outline"
        title="Health information (optional)"
        description="Only add what you are comfortable sharing.">
        <NoticeBanner
          tone="info"
          message="This information is provided by you. Carevia does not check it or use it to give medical advice."
        />
        <ChipGroup
          label="Blood group"
          options={BLOOD_GROUP_OPTIONS}
          value={values.bloodGroup}
          onChange={(b) => setValue('bloodGroup', b)}
          hint="Leave empty if you are not sure."
        />
        <GlassInput
          label="Known allergies"
          placeholder="e.g. Penicillin, peanuts"
          value={values.allergies}
          onChangeText={(v) => setValue('allergies', v)}
          onBlur={() => touch('allergies')}
          error={errors.allergies}
          multiline
          maxLength={PROFILE_LIMITS.allergies}
        />
        <GlassInput
          label="Other health notes"
          placeholder="Anything you want to remember"
          hint={`Up to ${PROFILE_LIMITS.notes} characters.`}
          value={values.notes}
          onChangeText={(v) => setValue('notes', v)}
          onBlur={() => touch('notes')}
          error={errors.notes}
          multiline
          maxLength={PROFILE_LIMITS.notes}
        />
      </ProfileSection>

      {saveError ? <NoticeBanner tone="danger" title="Not saved" message={saveError} /> : null}

      <View style={styles.actions}>
        <GlassButton
          title="Save changes"
          loading={saving}
          disabled={!form.isDirty}
          icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={onSave}
        />
        <GlassButton title="Cancel" variant="secondary" disabled={saving} onPress={() => router.back()} />
        {!form.isDirty ? (
          <AppText variant="caption" color="textSecondary" align="center">
            Make a change to enable Save.
          </AppText>
        ) : null}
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

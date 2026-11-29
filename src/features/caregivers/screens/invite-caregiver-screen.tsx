import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ChipGroup,
  DiscardChangesModal,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassInput,
  ICON_SIZE,
  IconButton,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { useForm } from '@/hooks/use-form';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { spacing, useAppTheme } from '@/theme';
import { makeInviteValidator, type InviteFormValues } from '@/validation/caregiver';

import { PermissionSwitches } from '../components/permission-switches';
import { DEFAULT_CARE_PERMISSIONS, INVITE_VALID_DAYS, RELATIONSHIP_OPTIONS } from '../constants';
import { toCareErrorMessage, useCare } from '../context/care-provider';

const INITIAL: InviteFormValues = {
  caregiverName: '',
  caregiverEmail: '',
  relationship: null,
  permissions: DEFAULT_CARE_PERMISSIONS,
};

export function InviteCaregiverScreen() {
  const { colors } = useAppTheme();
  const { invite, actor } = useCare();
  const ownEmail = actor?.email ?? '';
  const validate = useMemo(() => makeInviteValidator(ownEmail), [ownEmail]);
  const form = useForm({ initialValues: INITIAL, validate });
  const { values, errors, setValue, touch } = form;
  const [sending, setSending] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const guard = useUnsavedChangesGuard(form.isDirty && !sending && !createdId);

  useEffect(() => {
    if (createdId)
      router.replace({
        pathname: '/caregivers/[id]',
        params: { id: createdId },
      });
  }, [createdId]);

  const onSend = async () => {
    setSendError(null);
    if (!form.validateAll()) return;
    setSending(true);
    try {
      const link = await invite({
        caregiverName: values.caregiverName.trim(),
        caregiverEmail: values.caregiverEmail.trim(),
        relationship: values.relationship,
        permissions: values.permissions,
      });
      setCreatedId(link.id);
    } catch (error) {
      setSendError(toCareErrorMessage(error));
      setSending(false);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Invite a caregiver"
          subtitle="Fields marked * are required"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }>
      <GlassCard>
        <AppText variant="heading">Who are you inviting?</AppText>
        <GlassInput
          label="Their name *"
          placeholder="e.g. Ali Khan"
          value={values.caregiverName}
          onChangeText={(v) => setValue('caregiverName', v)}
          onBlur={() => touch('caregiverName')}
          error={errors.caregiverName}
          autoCapitalize="words"
          leftIcon={<Ionicons name="person-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
        />
        <GlassInput
          label="Their email address *"
          placeholder="name@example.com"
          hint="The invitation only works for a Carevia account with this email."
          value={values.caregiverEmail}
          onChangeText={(v) => setValue('caregiverEmail', v)}
          onBlur={() => touch('caregiverEmail')}
          error={errors.caregiverEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          leftIcon={<Ionicons name="mail-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
        />
        <ChipGroup
          label="Relationship (optional)"
          options={RELATIONSHIP_OPTIONS}
          value={values.relationship as (typeof RELATIONSHIP_OPTIONS)[number]['value'] | null}
          onChange={(r) => setValue('relationship', r)}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">What can they do?</AppText>
        <AppText color="textSecondary">
          Choose only what they need. You can change this later. They can never change your medicines or schedules.
        </AppText>
        <PermissionSwitches value={values.permissions} onChange={(p) => setValue('permissions', p)} />
      </GlassCard>

      <NoticeBanner
        tone="info"
        message={`You will get a one-time code to send them. It expires in ${INVITE_VALID_DAYS} days. They get no access until they accept.`}
      />

      {sendError ? <NoticeBanner tone="danger" title="Invitation not created" message={sendError} /> : null}

      <View style={styles.actions}>
        <GlassButton
          title="Create invitation"
          loading={sending}
          icon={<Ionicons name="paper-plane-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={onSend}
        />
        <GlassButton title="Cancel" variant="ghost" disabled={sending} onPress={() => router.back()} />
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

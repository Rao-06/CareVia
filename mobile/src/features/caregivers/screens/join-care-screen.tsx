import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassInput,
  ICON_SIZE,
  IconButton,
  NoticeBanner,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { isCaregiverAccount } from '@/features/auth/types';
import { spacing, useAppTheme } from '@/theme';

import { INVITE_CODE_LENGTH } from '../constants';
import { toCareErrorMessage, useCare } from '../context/care-provider';
import { careService } from '../services';
import type { InvitePreview } from '../types';
import { allowedLabels, formatDateTime } from '../utils/format';

/** Caregiver side: enter a code, see exactly what access is offered, then accept or decline. */
export function JoinCareScreen() {
  const { colors } = useAppTheme();
  const { actor, acceptInvite, declineInvite, peopleICareFor } = useCare();
  const alreadyHelping = isCaregiverAccount(useAuth().session?.user) && peopleICareFor.length > 0;
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [busy, setBusy] = useState<'check' | 'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  const [acceptedId, setAcceptedId] = useState<string | null>(null);

  useEffect(() => {
    if (acceptedId) router.replace({ pathname: '/caring/[id]', params: { id: acceptedId } });
  }, [acceptedId]);

  const cleaned = code.replace(/[\s-]/g, '').toUpperCase();

  const check = async () => {
    setError(null);
    if (cleaned.length !== INVITE_CODE_LENGTH) {
      setError(`The code has ${INVITE_CODE_LENGTH} letters and numbers.`);
      return;
    }
    if (!actor) return;
    setBusy('check');
    try {
      setPreview(await careService.previewInvite(actor, cleaned));
    } catch (e) {
      setError(toCareErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const accept = async () => {
    setError(null);
    setBusy('accept');
    try {
      const link = await acceptInvite(cleaned);
      setAcceptedId(link.id);
    } catch (e) {
      setError(toCareErrorMessage(e));
      setBusy(null);
    }
  };

  const decline = async () => {
    setError(null);
    setBusy('decline');
    try {
      await declineInvite(cleaned);
      setDeclined(true);
      setPreview(null);
    } catch (e) {
      setError(toCareErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Invitation code"
          subtitle="Help someone with their medicines"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }>
      {alreadyHelping ? (
        <GlassCard>
          <NoticeBanner
            tone="info"
            message={`A caregiver account helps one person, and you already help ${peopleICareFor[0]!.patientName}. To help someone else, stop helping first.`}
          />
          <GlassButton title="Back" onPress={() => router.back()} />
        </GlassCard>
      ) : declined ? (
        <GlassCard>
          <NoticeBanner
            tone="success"
            message="You declined the invitation. They have been told in their access history."
          />
          <GlassButton title="Done" onPress={() => router.back()} />
        </GlassCard>
      ) : preview ? (
        <GlassCard>
          <AppText variant="heading">{preview.patientName} invites you</AppText>
          <AppText>If you accept, you will be able to:</AppText>
          <View style={styles.list}>
            {allowedLabels(preview.permissions).map((label) => (
              <View key={label} style={styles.row}>
                <Ionicons name="checkmark-circle" size={ICON_SIZE.md} color={colors.success} />
                <AppText style={styles.flex}>{label}</AppText>
              </View>
            ))}
          </View>
          <AppText variant="caption" color="textSecondary">
            You cannot change their medicines or schedules. {preview.patientName} can change your access or remove it at
            any time. The invitation expires on {formatDateTime(preview.expiresAt)}.
          </AppText>
          {error ? <NoticeBanner tone="danger" message={error} /> : null}
          <GlassButton
            title="Accept invitation"
            loading={busy === 'accept'}
            disabled={busy !== null}
            icon={<Ionicons name="checkmark" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={accept}
          />
          <GlassButton
            title="Decline"
            variant="ghost"
            loading={busy === 'decline'}
            disabled={busy !== null}
            onPress={decline}
          />
        </GlassCard>
      ) : (
        <GlassCard>
          <AppText color="textSecondary">
            Enter the {INVITE_CODE_LENGTH}-character code that was sent to you. It only works if you are signed in with
            the email address it was sent to{actor ? ` (you are signed in as ${actor.email})` : ''}.
          </AppText>
          <GlassInput
            label="Invitation code"
            placeholder="e.g. ABC 234"
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={INVITE_CODE_LENGTH + 2}
            returnKeyType="done"
            onSubmitEditing={check}
            leftIcon={<Ionicons name="key-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
          />
          {error ? <NoticeBanner tone="danger" message={error} /> : null}
          <GlassButton title="Check code" loading={busy === 'check'} onPress={check} />
        </GlassCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
});

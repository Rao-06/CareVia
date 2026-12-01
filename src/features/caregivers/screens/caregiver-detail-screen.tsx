import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import {
  AppText,
  Avatar,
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
import { fontFamily, radius, spacing, useAppTheme } from '@/theme';

import { PermissionSwitches } from '../components/permission-switches';
import { STATUS_LABELS } from '../constants';
import { toCareErrorMessage, useCare } from '../context/care-provider';
import { careService } from '../services';
import type { CareEvent, CarePermissions } from '../types';
import { formatDateTime, formatInviteCode, inviteShareMessage } from '../utils/format';

/** Patient's view of one caregiver: invitation, permissions, removal and access history. */
export function CaregiverDetailScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, myCaregivers, actor, updatePermissions, revoke } = useCare();
  const link = myCaregivers.find((l) => l.id === id);

  const [draft, setDraft] = useState<CarePermissions | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'danger';
    text: string;
  } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [history, setHistory] = useState<CareEvent[] | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!actor || !link) return;
    let active = true;
    careService
      .listEvents(actor, link.id)
      .then((list) => active && setHistory(list))
      .catch(() => active && setHistory([]));
    return () => {
      active = false;
    };
  }, [actor, link, historyVersion]);

  const header = (
    <GlassHeader
      title="Caregiver"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading…" />
      </Screen>
    );
  }
  if (!link) {
    return (
      <Screen header={header}>
        <EmptyState
          icon="help-circle-outline"
          title="Not found"
          message="This caregiver could not be found."
          action={<GlassButton title="Go back" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const permissions = draft ?? link.permissions;
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(link.permissions);
  const editable = link.status === 'active' || link.status === 'pending';

  const savePermissions = async () => {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      await updatePermissions(link.id, draft);
      setDraft(null);
      setHistoryVersion((n) => n + 1);
      setMessage({ tone: 'success', text: 'Permissions saved.' });
    } catch (error) {
      setMessage({ tone: 'danger', text: toCareErrorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await revoke(link.id);
      setConfirmRemove(false);
      setDraft(null);
      setHistoryVersion((n) => n + 1);
      setMessage({
        tone: 'success',
        text: link.status === 'pending' ? 'Invitation cancelled.' : `${link.caregiverName} no longer has access.`,
      });
    } catch (error) {
      setConfirmRemove(false);
      setMessage({ tone: 'danger', text: toCareErrorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const share = () => {
    if (!link.inviteCode || !actor) return;
    Share.share({
      message: inviteShareMessage(actor.name, link.inviteCode, link.caregiverEmail, link.inviteExpiresAt),
    }).catch(() => undefined);
  };

  return (
    <Screen header={header}>
      <GlassCard style={styles.summary}>
        <View style={styles.identity}>
          <Avatar name={link.caregiverName} size={64} />
          <View style={styles.flex}>
            <AppText variant="heading" color="primaryDeep" style={styles.name}>
              {link.caregiverName}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              {[link.relationship, link.caregiverEmail].filter(Boolean).join(' · ')}
            </AppText>
            <View
              style={[
                styles.statusChip,
                {
                  backgroundColor:
                    link.status === 'active'
                      ? colors.successSoft
                      : link.status === 'pending'
                        ? colors.warningSoft
                        : colors.surfaceMuted,
                },
              ]}>
              <AppText
                variant="label"
                color={link.status === 'active' ? 'success' : link.status === 'pending' ? 'warning' : 'textSecondary'}>
                {STATUS_LABELS[link.status]}
              </AppText>
            </View>
          </View>
        </View>
      </GlassCard>

      {link.status === 'pending' && link.inviteCode ? (
        <GlassCard>
          <AppText variant="heading">Invitation code</AppText>
          <View style={[styles.codeBox, { backgroundColor: colors.primarySoft }]}>
            <AppText
              style={[styles.code, { color: colors.primaryDeep }]}
              accessibilityLabel={`Invitation code: ${link.inviteCode.split('').join(' ')}`}
              selectable>
              {formatInviteCode(link.inviteCode)}
            </AppText>
          </View>
          <AppText color="textSecondary">
            Send this code to {link.caregiverName}. It only works for {link.caregiverEmail} and expires on{' '}
            {formatDateTime(link.inviteExpiresAt)}.
          </AppText>
          <GlassButton
            title="Share invitation"
            icon={<Ionicons name="share-social-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={share}
          />
        </GlassCard>
      ) : null}

      <GlassCard>
        <AppText variant="heading">{editable ? 'What they can do' : 'What they could do'}</AppText>
        <PermissionSwitches value={permissions} onChange={setDraft} disabled={!editable || saving} />
        {changed ? (
          <View style={styles.actions}>
            <GlassButton title="Save permissions" loading={saving} onPress={savePermissions} />
            <GlassButton
              size="sm"
              title="Undo changes"
              variant="ghost"
              disabled={saving}
              onPress={() => setDraft(null)}
            />
          </View>
        ) : null}
      </GlassCard>

      {message ? <NoticeBanner tone={message.tone} message={message.text} /> : null}

      {editable ? (
        <GlassButton
          title={link.status === 'pending' ? 'Cancel invitation' : 'Remove access'}
          variant="dangerGhost"
          icon={<Ionicons name="person-remove-outline" size={ICON_SIZE.md} color={colors.danger} />}
          onPress={() => setConfirmRemove(true)}
        />
      ) : null}

      <GlassCard>
        <AppText variant="heading">Access history</AppText>
        {history === null ? (
          <AppText color="textSecondary">Loading…</AppText>
        ) : history.length === 0 ? (
          <AppText color="textSecondary">Nothing yet.</AppText>
        ) : (
          history.map((event) => (
            <InfoRow key={event.id} icon="time-outline" label={formatDateTime(event.at)} value={event.description} />
          ))
        )}
      </GlassCard>

      <GlassModal
        visible={confirmRemove}
        title={link.status === 'pending' ? 'Cancel this invitation?' : `Remove ${link.caregiverName}’s access?`}
        closeLabel="Keep"
        onClose={() => setConfirmRemove(false)}
        actions={
          <GlassButton
            title={link.status === 'pending' ? 'Cancel invitation' : 'Remove access'}
            variant="danger"
            loading={saving}
            onPress={remove}
          />
        }>
        <AppText>
          {link.status === 'pending'
            ? 'The code will stop working straight away.'
            : `${link.caregiverName} will immediately stop seeing your information. Doses they already marked stay in your records.`}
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
    gap: 2,
  },
  name: {
    fontSize: 20,
    lineHeight: 28,
  },
  statusChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    marginTop: spacing.xs,
  },
  codeBox: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
  },
  code: {
    fontFamily: fontFamily.extraBold,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: 4,
  },
  actions: {
    gap: spacing.xs,
  },
});

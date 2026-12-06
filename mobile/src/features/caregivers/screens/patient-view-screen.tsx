import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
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
  StatusBadge,
} from '@/components/ui';
import { getDoseStatus } from '@/features/dashboard/logic/dose-status';
import { spacing, useAppTheme } from '@/theme';
import type { DoseAction, ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

import { SharedMedicinesCard, SharedPrescriptionsCard } from '../components/shared-records';
import { toCareErrorMessage, useCare } from '../context/care-provider';
import { careService } from '../services';
import { listMySuggestions } from '../services/suggestions';
import type { CareSuggestion, PatientView } from '../types';

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; view: PatientView };

/**
 * What a caregiver sees about one patient. Every section appears only if the
 * patient allowed it — the data for other sections is never sent at all.
 */
export function PatientViewScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { actor, leave, cancelLeave } = useCare();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const [busyDose, setBusyDose] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [sent, setSent] = useState<CareSuggestion[]>([]);

  useEffect(() => {
    if (!actor) return;
    let active = true;
    careService
      .getPatientView(actor, id, new Date())
      .then((view) => {
        if (!active) return;
        setNow(new Date());
        setLoad({ status: 'ready', view });
      })
      .catch((e) => active && setLoad({ status: 'error', message: toCareErrorMessage(e) }));
    // What this caregiver sent and what was decided (only with Carevia's server).
    if (careService.mode === 'backend') {
      listMySuggestions(id)
        .then((list) => active && setSent(list))
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [actor, id, version]);

  // Refresh when returning to the screen: access or doses may have changed.
  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  useFocusEffect(refresh);

  const header = (
    <GlassHeader
      title={load.status === 'ready' ? load.view.link.patientName : 'Shared with you'}
      subtitle="Shared with you"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
      right={<IconButton icon="refresh" accessibilityLabel="Refresh" onPress={refresh} />}
    />
  );

  if (load.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState message="Loading what was shared with you…" />
      </Screen>
    );
  }
  if (load.status === 'error') {
    return (
      <Screen header={header}>
        <EmptyState
          icon="lock-closed-outline"
          title="Not available"
          message={load.message}
          action={<GlassButton title="Back to caregivers" onPress={() => router.back()} />}
        />
      </Screen>
    );
  }

  const { view } = load;
  const { link } = view;
  const canRecord = link.permissions.recordDoses;

  const act = async (dose: ScheduledDose, action: DoseAction | 'undo') => {
    if (!actor) return;
    setActionError(null);
    setBusyDose(dose.id);
    try {
      if (action === 'undo') await careService.undoDose(actor, link.id, dose.id, new Date());
      else await careService.recordDose(actor, link.id, dose.id, action, new Date());
      refresh();
    } catch (e) {
      setActionError(toCareErrorMessage(e));
    } finally {
      setBusyDose(null);
    }
  };

  // Stopping needs the patient's approval: this only sends the request, and
  // access stays as it is until they decide.
  const onLeave = async () => {
    setLeaving(true);
    setActionError(null);
    try {
      await leave(link.id);
      refresh();
    } catch (e) {
      setActionError(toCareErrorMessage(e));
    } finally {
      setConfirmLeave(false);
      setLeaving(false);
    }
  };

  const onCancelLeave = async () => {
    setCancelling(true);
    setActionError(null);
    try {
      await cancelLeave(link.id);
      refresh();
    } catch (e) {
      setActionError(toCareErrorMessage(e));
    } finally {
      setCancelling(false);
    }
  };

  const firstName = link.patientName.split(' ')[0] || link.patientName;
  const leaveRequested = Boolean(link.leaveRequestedAt);

  const nothingShared = !view.medicines && !view.todayDoses && !view.health;

  return (
    <Screen header={header}>
      {leaveRequested ? (
        <GlassCard>
          <View style={styles.waitHead}>
            <Ionicons name="hourglass-outline" size={ICON_SIZE.md} color={colors.warning} />
            <AppText variant="heading" style={styles.flex}>
              Waiting for {firstName} to approve
            </AppText>
          </View>
          <AppText color="textSecondary">
            You asked to stop helping {link.patientName}. We emailed them; until they approve, you still see what they
            share and they still count on you.
          </AppText>
          <GlassButton title="Cancel my request" variant="outline" loading={cancelling} onPress={onCancelLeave} />
        </GlassCard>
      ) : null}
      {actionError && !view.todayDoses ? <NoticeBanner tone="danger" message={actionError} /> : null}
      <NoticeBanner
        tone="info"
        message={`${link.patientName} chose what to share with you. Carevia does not give medical advice — if you are worried, contact their doctor.`}
      />

      {nothingShared ? (
        <EmptyState
          icon="eye-off-outline"
          title="Nothing shared right now"
          message={`${link.patientName} has not turned on any information for you to see.`}
        />
      ) : null}

      {view.todayDoses ? (
        <GlassCard>
          <AppText variant="heading">Today&apos;s doses</AppText>
          {view.todayDoses.length === 0 ? (
            <AppText color="textSecondary">No doses planned for today.</AppText>
          ) : (
            view.todayDoses.map((dose) => {
              const status = getDoseStatus(dose, now);
              const recordedByMe = dose.record?.recordedBy.userId === actor?.userId;
              return (
                <View key={dose.id} style={[styles.dose, { borderColor: colors.border }]}>
                  <View style={styles.doseHead}>
                    <AppText variant="bodyStrong" style={styles.flex}>
                      {formatTime(new Date(dose.scheduledAt))} · {dose.medicineName}
                    </AppText>
                    <StatusBadge status={status} />
                  </View>
                  {dose.strength || dose.doseAmount ? (
                    <AppText variant="caption" color="textSecondary">
                      {[dose.strength, dose.doseAmount].filter(Boolean).join(' · ')}
                    </AppText>
                  ) : null}
                  {dose.record ? (
                    <AppText variant="caption" color="textSecondary">
                      Marked {dose.record.action} by{' '}
                      {dose.record.recordedBy.role === 'patient'
                        ? link.patientName
                        : recordedByMe
                          ? 'you'
                          : dose.record.recordedBy.name}{' '}
                      at {formatTime(new Date(dose.record.recordedAt))}
                    </AppText>
                  ) : null}
                  {canRecord && !dose.record && (status === 'due' || status === 'missed') ? (
                    <View style={styles.doseActions}>
                      <GlassButton
                        flex
                        title={`${link.patientName.split(' ')[0]} has taken it`}
                        loading={busyDose === dose.id}
                        disabled={busyDose !== null}
                        icon={<Ionicons name="checkmark-circle-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                        onPress={() => act(dose, 'taken')}
                      />
                      <GlassButton
                        flex
                        title="Skipped"
                        variant="outline"
                        disabled={busyDose !== null}
                        onPress={() => act(dose, 'skipped')}
                      />
                    </View>
                  ) : null}
                  {canRecord && recordedByMe ? (
                    <GlassButton
                      size="sm"
                      title="Undo my record"
                      variant="outline"
                      loading={busyDose === dose.id}
                      onPress={() => act(dose, 'undo')}
                    />
                  ) : null}
                </View>
              );
            })
          )}
          {canRecord ? (
            <AppText variant="caption" color="textSecondary">
              Only mark a dose as taken if you know it was actually taken.
            </AppText>
          ) : null}
          {actionError ? <NoticeBanner tone="danger" message={actionError} /> : null}
        </GlassCard>
      ) : null}

      {view.medicines ? <SharedMedicinesCard medicines={view.medicines} schedules={view.schedules} /> : null}
      {view.prescriptions ? <SharedPrescriptionsCard prescriptions={view.prescriptions} /> : null}

      {view.medicines && careService.mode === 'backend' ? (
        <GlassCard>
          <AppText variant="heading">Add for {link.patientName.split(' ')[0]}</AppText>
          <AppText color="textSecondary">
            Suggest a medicine or send a prescription photo. {link.patientName.split(' ')[0]} decides to keep or remove
            it; nothing is added until they keep it.
          </AppText>
          <GlassButton
            title="Suggest a medicine"
            icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={() => router.push({ pathname: '/caring/[id]/suggest-medicine', params: { id: link.id, name: link.patientName } })}
          />
          <GlassButton
            title="Send a prescription photo"
            variant="secondary"
            icon={<Ionicons name="scan-outline" size={ICON_SIZE.md} color={colors.primary} />}
            onPress={() => router.push({ pathname: '/caring/[id]/send-prescription', params: { id: link.id, name: link.patientName } })}
          />
          {sent.length > 0 ? (
            <View style={styles.sent}>
              <AppText variant="label">What you sent</AppText>
              {sent.slice(0, 10).map((x) => (
                <InfoRow
                  key={x.id}
                  icon={x.kind === 'medicine' ? 'medkit-outline' : 'document-text-outline'}
                  label={x.status === 'pending' ? 'Waiting for approval' : x.status === 'kept' ? 'Kept' : 'Removed'}
                  value={x.kind === 'medicine' ? (x.medicine?.name ?? 'Medicine') : 'Prescription photo'}
                />
              ))}
            </View>
          ) : null}
        </GlassCard>
      ) : null}

      {view.health ? (
        <GlassCard>
          <AppText variant="heading">Health information</AppText>
          <AppText variant="caption" color="textSecondary">
            Provided by {link.patientName}. Not checked by Carevia.
          </AppText>
          <InfoRow icon="water-outline" label="Blood group" value={view.health.bloodGroup} />
          <InfoRow icon="alert-circle-outline" label="Known allergies" value={view.health.allergies} />
          <InfoRow icon="document-text-outline" label="Health notes" value={view.health.notes} />
        </GlassCard>
      ) : null}

      {leaveRequested ? null : (
        <GlassButton
          title="Stop helping"
          variant="dangerGhost"
          icon={<Ionicons name="exit-outline" size={ICON_SIZE.md} color={colors.danger} />}
          onPress={() => setConfirmLeave(true)}
        />
      )}

      <GlassModal
        visible={confirmLeave}
        title={`Stop helping ${link.patientName}?`}
        closeLabel="Keep helping"
        onClose={() => setConfirmLeave(false)}
        actions={<GlassButton title="Ask to stop" variant="danger" loading={leaving} onPress={onLeave} />}>
        <AppText>
          {firstName} will get an email and must approve before you stop. Until then you keep helping and still see
          what they share. Once approved, you will no longer see their information; they can invite you again later.
        </AppText>
      </GlassModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  dose: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  doseHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  doseActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flex: {
    flex: 1,
  },
  waitHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sent: {
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
});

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
import { medicineFormLabel } from '@/features/medicines/constants';
import { spacing, useAppTheme } from '@/theme';
import type { DoseAction, ScheduledDose } from '@/types/dose';
import { formatTime } from '@/utils/date';

import { toCareErrorMessage, useCare } from '../context/care-provider';
import { careService } from '../services';
import type { PatientView } from '../types';

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; view: PatientView };

/**
 * What a caregiver sees about one patient. Every section appears only if the
 * patient allowed it — the data for other sections is never sent at all.
 */
export function PatientViewScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { actor, leave } = useCare();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const [busyDose, setBusyDose] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [now, setNow] = useState(() => new Date());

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

  const onLeave = async () => {
    setLeaving(true);
    try {
      await leave(link.id);
      setConfirmLeave(false);
      router.back();
    } catch (e) {
      setConfirmLeave(false);
      setLeaving(false);
      setActionError(toCareErrorMessage(e));
    }
  };

  const nothingShared = !view.medicines && !view.todayDoses && !view.health;

  return (
    <Screen header={header}>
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

      {view.medicines ? (
        <GlassCard>
          <AppText variant="heading">Medicines ({view.medicines.length})</AppText>
          {view.medicines.length === 0 ? (
            <AppText color="textSecondary">No medicines in their list.</AppText>
          ) : (
            view.medicines.map((m) => (
              <InfoRow
                key={m.id}
                icon="medkit-outline"
                label={[m.strength, medicineFormLabel(m.form), m.doseAmount].filter(Boolean).join(' · ')}
                value={`${m.name}${m.instructions ? ` — ${m.instructions}` : ''}`}
              />
            ))
          )}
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

      <GlassButton
        title="Stop helping"
        variant="dangerGhost"
        icon={<Ionicons name="exit-outline" size={ICON_SIZE.md} color={colors.danger} />}
        onPress={() => setConfirmLeave(true)}
      />

      <GlassModal
        visible={confirmLeave}
        title={`Stop helping ${link.patientName}?`}
        closeLabel="Keep helping"
        onClose={() => setConfirmLeave(false)}
        actions={<GlassButton title="Stop helping" variant="danger" loading={leaving} onPress={onLeave} />}>
        <AppText>You will no longer see their information. They can invite you again later.</AppText>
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
});

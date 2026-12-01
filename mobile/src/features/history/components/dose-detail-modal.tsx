import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, GlassModal, InfoRow, NoticeBanner, StatusBadge } from '@/components/ui';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { spacing } from '@/theme';
import type { DoseAction } from '@/types/dose';
import { formatLongDate, formatTime } from '@/utils/date';

import type { HistoryEntry } from '../types';
import { describeRecord, recordedLate } from '../utils/format';

export interface DoseDetailModalProps {
  entry: HistoryEntry | null;
  ownUserId: string | null;
  onClose: () => void;
}

/**
 * Details of one past dose. The patient can mark a missed dose they did take
 * (saved with today's time, so it shows as marked later), or undo a record.
 * Nothing here is ever set automatically.
 */
export function DoseDetailModal({ entry, ownUserId, onClose }: DoseDetailModalProps) {
  const { recordDose, undoDose } = useSchedules();
  const [busy, setBusy] = useState<DoseAction | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  const run = async (kind: DoseAction | 'undo') => {
    if (!entry) return;
    setError(null);
    setBusy(kind);
    try {
      if (kind === 'undo') await undoDose(entry.dose.id);
      else await recordDose(entry.dose, kind);
      onClose();
    } catch {
      setError('That could not be saved. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const dose = entry?.dose;
  const planned = dose ? new Date(dose.scheduledAt) : null;
  const record = dose?.record ?? null;

  let actions = null;
  if (entry && dose) {
    actions = record ? (
      <GlassButton
        title="Undo this record"
        variant="secondary"
        loading={busy === 'undo'}
        disabled={busy !== null}
        onPress={() => run('undo')}
      />
    ) : (
      <View style={styles.actions}>
        <GlassButton
          title="I took this dose"
          loading={busy === 'taken'}
          disabled={busy !== null}
          onPress={() => run('taken')}
        />
        <GlassButton
          title="I skipped this dose"
          variant="ghost"
          loading={busy === 'skipped'}
          disabled={busy !== null}
          onPress={() => run('skipped')}
        />
      </View>
    );
  }

  return (
    <GlassModal visible={entry !== null} title={dose?.medicineName ?? 'Dose'} onClose={close} actions={actions}>
      {entry && dose && planned ? (
        <View style={styles.body}>
          <StatusBadge status={entry.status} />
          <InfoRow
            icon="calendar-outline"
            label="Planned for"
            value={`${formatLongDate(entry.day)} at ${formatTime(planned)}`}
          />
          <InfoRow
            icon="eyedrop-outline"
            label="Amount per dose"
            value={[dose.strength, dose.doseAmount].filter(Boolean).join(' · ') || null}
          />
          <InfoRow icon="document-text-outline" label="Instructions" value={dose.instructions} />
          {record ? (
            <AppText variant="caption" color="textSecondary">
              {describeRecord(record, ownUserId)}
              {recordedLate(dose.scheduledAt, dose.dueWindowMinutes, record)
                ? ' (after the planned time had passed)'
                : ''}
              .
            </AppText>
          ) : (
            <AppText variant="caption" color="textSecondary">
              {entry.status === 'missed'
                ? 'Nothing was marked for this dose in time. If you did take it, you can mark it now — it will be saved as marked later.'
                : 'This dose is due now.'}{' '}
              Only mark a dose as taken if you actually took it.
            </AppText>
          )}
          {entry.medicineRemoved ? (
            <NoticeBanner tone="info" message="This medicine has been deleted. The record is kept in your history." />
          ) : null}
          {error ? <NoticeBanner tone="danger" message={error} /> : null}
        </View>
      ) : null}
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.xs,
  },
});

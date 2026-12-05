import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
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
import { pickPrescriptionPhoto, type PhotoSource } from '@/features/prescriptions/services/pick-prescription-photo';
import { radius, spacing, useAppTheme } from '@/theme';

import { toCareErrorMessage } from '../context/care-provider';
import { sendPrescriptionPhoto } from '../services/suggestions';

/**
 * A caregiver sends a photo of a prescription for the person they help. It
 * becomes their prescription only if they keep it; a removed photo is deleted.
 */
export function SendPrescriptionScreen() {
  const { colors } = useAppTheme();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const who = name || 'They';
  const [photo, setPhoto] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const pick = async (source: PhotoSource) => {
    setError(null);
    const result = await pickPrescriptionPhoto(source);
    if (result.status === 'picked') setPhoto(result.uri);
    else if (result.status === 'denied' || result.status === 'error') setError(result.message);
  };

  const send = async () => {
    if (!photo) return;
    setError(null);
    setBusy(true);
    try {
      await sendPrescriptionPhoto(id, photo, notes.trim() || null);
      setSent(true);
    } catch (e) {
      setError(toCareErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <GlassHeader
      title="Send a prescription"
      subtitle={name ? `For ${name}` : undefined}
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  if (sent) {
    return (
      <Screen header={header}>
        <GlassCard>
          <View style={styles.block}>
            <Ionicons name="checkmark-circle" size={ICON_SIZE.lg} color={colors.success} />
            <AppText variant="bodyStrong">Sent for approval</AppText>
            <AppText>{who} will see the photo and decide to keep or remove it.</AppText>
            <GlassButton title="Done" onPress={() => router.back()} />
          </View>
        </GlassCard>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <NoticeBanner
        tone="info"
        title="Waits for approval"
        message={`${who} decides whether to keep this prescription. It is not added until they keep it.`}
      />
      <GlassCard>
        <View style={styles.block}>
          {photo ? (
            <Image source={{ uri: photo }} style={[styles.photo, { backgroundColor: colors.surfaceMuted }]} contentFit="contain" />
          ) : (
            <AppText color="textSecondary">Take a clear photo of the whole prescription.</AppText>
          )}
          <View style={styles.row}>
            <GlassButton
              flex
              title={photo ? 'Retake' : 'Take photo'}
              variant={photo ? 'outline' : 'primary'}
              icon={<Ionicons name="camera-outline" size={ICON_SIZE.md} color={photo ? colors.primary : colors.onPrimary} />}
              onPress={() => pick('camera')}
            />
            <GlassButton flex title="Gallery" variant="outline" onPress={() => pick('library')} />
          </View>
          <GlassInput
            label="Note (optional)"
            placeholder="e.g. From Dr. Ahmed's visit today"
            value={notes}
            onChangeText={setNotes}
            maxLength={500}
          />
          {error ? <NoticeBanner tone="danger" message={error} /> : null}
          <GlassButton
            title="Send for approval"
            loading={busy}
            disabled={!photo}
            icon={<Ionicons name="send-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={send}
          />
        </View>
      </GlassCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  photo: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
  },
});

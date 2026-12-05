import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ButtonRow,
  DateField,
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
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { ApiError } from '@/services/api';
import { radius, spacing, useAppTheme } from '@/theme';

import { usePrescriptions } from '../context/prescriptions-provider';
import { pickPrescriptionPhoto, prescriptionService, type PhotoSource } from '../services';

const LIMITS = { doctorName: 80, notes: 500 } as const;

const PHOTO_TIPS = [
  'Lay the paper flat in good light',
  'Fit the whole page in the photo',
  'Hold still so the writing is sharp',
];

/** Add a prescription: photo (required) plus optional doctor, date and notes. */
export function NewPrescriptionScreen() {
  const { colors } = useAppTheme();
  const { add } = usePrescriptions();
  // A photo taken or chosen through the Scan button arrives here as `photo`.
  const params = useLocalSearchParams<{ photo?: string }>();
  const [imageUri, setImageUri] = useState<string | null>(() =>
    typeof params.photo === 'string' && params.photo ? params.photo : null,
  );
  const [doctorName, setDoctorName] = useState('');
  const [issuedDate, setIssuedDate] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [picking, setPicking] = useState<PhotoSource | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const hasChanges = imageUri !== null || doctorName.trim() !== '' || issuedDate !== null || notes.trim() !== '';
  const guard = useUnsavedChangesGuard(hasChanges && !saving && !savedId);

  useEffect(() => {
    if (savedId)
      router.replace({
        pathname: '/prescription/[id]',
        // justAdded: the details screen confirms the save and, on Premium,
        // asks whether to read the medicines from the photo.
        params: { id: savedId, justAdded: '1' },
      });
  }, [savedId]);

  const choosePhoto = async (source: PhotoSource) => {
    setPhotoError(null);
    setPicking(source);
    const result = await pickPrescriptionPhoto(source);
    setPicking(null);
    if (result.status === 'picked') setImageUri(result.uri);
    else if (result.status === 'denied' || result.status === 'error') setPhotoError(result.message);
  };

  const onSave = async () => {
    setSaveError(null);
    if (!imageUri) {
      setPhotoError('Please take or choose a photo of your prescription first.');
      return;
    }
    setSaving(true);
    try {
      const prescription = await add({
        imageUri,
        doctorName: doctorName.trim() || null,
        issuedDate,
        notes: notes.trim() || null,
      });
      setSavedId(prescription.id);
    } catch (error) {
      // Say why when the server told us (e.g. the photo is too large); otherwise a general message.
      setSaveError(
        error instanceof ApiError && error.status > 0
          ? `The prescription could not be saved. ${error.message}`
          : 'The prescription could not be saved. Please check your connection and try again.',
      );
      setSaving(false);
    }
  };

  return (
    <Screen
      header={
        <GlassHeader
          title="Add Prescription"
          subtitle="A photo is required"
          left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
        />
      }>
      <GlassCard>
        <AppText variant="heading">Prescription photo</AppText>
        {imageUri ? (
          <>
            <Image
              source={{ uri: imageUri }}
              style={[styles.preview, { backgroundColor: colors.surfaceMuted }]}
              contentFit="contain"
              accessibilityLabel="Photo of your prescription"
            />
            <AppText variant="caption" color="textSecondary">
              Check that the whole page is in the photo and the writing is sharp.
            </AppText>
            <ButtonRow>
              <GlassButton
                title="Retake"
                variant="outline"
                size="sm"
                flex
                loading={picking === 'camera'}
                disabled={picking !== null}
                icon={<Ionicons name="camera-outline" size={ICON_SIZE.sm} color={colors.primary} />}
                onPress={() => choosePhoto('camera')}
              />
              <GlassButton
                title="Choose another"
                variant="outline"
                size="sm"
                flex
                loading={picking === 'library'}
                disabled={picking !== null}
                icon={<Ionicons name="images-outline" size={ICON_SIZE.sm} color={colors.primary} />}
                onPress={() => choosePhoto('library')}
              />
            </ButtonRow>
          </>
        ) : (
          <>
            <View style={styles.tips}>
              {PHOTO_TIPS.map((tip) => (
                <View key={tip} style={styles.tipRow}>
                  <Ionicons name="checkmark-circle" size={ICON_SIZE.sm} color={colors.emerald} />
                  <AppText color="textSecondary">{tip}</AppText>
                </View>
              ))}
            </View>
            <ButtonRow>
              <GlassButton
                title="Take Photo"
                flex
                loading={picking === 'camera'}
                disabled={picking !== null}
                icon={<Ionicons name="camera-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={() => choosePhoto('camera')}
              />
              <GlassButton
                title="Gallery"
                variant="secondary"
                flex
                loading={picking === 'library'}
                disabled={picking !== null}
                icon={<Ionicons name="images-outline" size={ICON_SIZE.md} color={colors.primary} />}
                onPress={() => choosePhoto('library')}
              />
            </ButtonRow>
          </>
        )}
        {photoError ? <NoticeBanner tone="danger" message={photoError} /> : null}
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">Details (optional)</AppText>
        <GlassInput
          label="Doctor or clinic"
          placeholder="e.g. Dr. Ahmed"
          value={doctorName}
          onChangeText={setDoctorName}
          maxLength={LIMITS.doctorName}
          autoCapitalize="words"
        />
        <DateField
          label="Date on the prescription"
          value={issuedDate}
          onChange={setIssuedDate}
          maximumDate={new Date()}
          placeholder="Choose a date"
        />
        <GlassInput
          label="Notes"
          placeholder="Anything you want to remember"
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={LIMITS.notes}
        />
      </GlassCard>

      <NoticeBanner
        tone="info"
        message={
          prescriptionService.mode === 'backend'
            ? 'Your prescription photo is stored privately on Carevia’s server. Only you can see it.'
            : 'Your prescription photo stays private. In this preview it is kept only on this phone, and only until the app closes.'
        }
      />

      {saveError ? <NoticeBanner tone="danger" title="Not saved" message={saveError} /> : null}

      <View style={styles.actions}>
        <GlassButton
          title="Save prescription"
          loading={saving}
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
  preview: {
    width: '100%',
    aspectRatio: 3 / 4,
    maxHeight: 420,
    borderRadius: radius.md,
  },
  tips: {
    gap: spacing.sm,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
});

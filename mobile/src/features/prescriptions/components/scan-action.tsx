import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, BottomSheet, NoticeBanner, type IconName } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import { pickPrescriptionPhoto, type PhotoSource } from '../services';

interface ScanActionValue {
  /** Opens the "Scan a prescription" sheet (Take Photo / Choose from Gallery). */
  openScan: () => void;
}

const ScanActionContext = createContext<ScanActionValue | null>(null);

/** Time for the sheet to finish closing before the camera or gallery opens over it. */
const SHEET_CLOSE_MS = 320;

/**
 * The prescription scanner action, shared by the centre Scan button in the
 * tab bar, the dashboard's "Scan" shortcut and the Prescriptions screen.
 *
 * Flow: sheet → Take Photo (camera, asks permission) or Choose from Gallery →
 * the picked photo opens the existing Add Prescription screen with a preview,
 * where the patient can retake it or continue. Reading (OCR) and review then
 * follow the existing prescription workflow. If permission is denied or the
 * picker fails, the sheet reopens with a clear explanation.
 */
export function ScanActionProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<PhotoSource | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const openScan = useCallback(() => {
    setMessage(null);
    setOpen(true);
  }, []);

  const choose = (source: PhotoSource) => {
    setBusy(source);
    setOpen(false);
    timer.current = setTimeout(() => {
      pickPrescriptionPhoto(source)
        .then((result) => {
          if (result.status === 'picked') {
            router.push({
              pathname: '/prescription/new',
              params: { photo: result.uri },
            });
          } else if (result.status === 'denied' || result.status === 'error') {
            setMessage(result.message);
            setOpen(true);
          }
        })
        .finally(() => setBusy(null));
    }, SHEET_CLOSE_MS);
  };

  const value = useMemo(() => ({ openScan }), [openScan]);

  return (
    <ScanActionContext.Provider value={value}>
      {children}
      <BottomSheet
        visible={open}
        title="Scan a prescription"
        subtitle="Photograph the whole page in good light. You check everything before it is saved."
        onClose={() => setOpen(false)}>
        <View style={styles.options}>
          <ScanOption
            icon="camera"
            title="Take Photo"
            description="Use your camera"
            disabled={busy !== null}
            onPress={() => choose('camera')}
          />
          <ScanOption
            icon="images"
            title="Choose from Gallery"
            description="Pick a saved photo"
            disabled={busy !== null}
            onPress={() => choose('library')}
          />
        </View>
        {busy ? <BusyRow /> : null}
        {message ? <NoticeBanner tone="warning" message={message} /> : null}
      </BottomSheet>
    </ScanActionContext.Provider>
  );
}

export function useScanAction(): ScanActionValue {
  const context = useContext(ScanActionContext);
  if (!context) throw new Error('useScanAction must be used inside <ScanActionProvider>.');
  return context;
}

function BusyRow() {
  const { colors } = useAppTheme();
  return (
    <View style={styles.busy} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.emerald} />
      <AppText color="textSecondary">Opening…</AppText>
    </View>
  );
}

function ScanOption({
  icon,
  title,
  description,
  disabled,
  onPress,
}: {
  icon: IconName;
  title: string;
  description: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: pressed ? colors.primarySoft : colors.surfaceMuted,
          borderColor: pressed ? colors.emerald : colors.border,
          opacity: disabled ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}>
      <View style={[styles.optionIcon, { backgroundColor: colors.primary }]}>
        <Ionicons name={icon} size={26} color={colors.onPrimary} />
      </View>
      <AppText variant="bodyStrong" align="center">
        {title}
      </AppText>
      <AppText variant="caption" color="textSecondary" align="center">
        {description}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  option: {
    flexGrow: 1,
    flexBasis: 140,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  optionIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
});

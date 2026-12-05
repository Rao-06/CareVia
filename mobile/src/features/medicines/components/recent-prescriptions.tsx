import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, GlassButton, ICON_SIZE, SettingsList, SettingsRow } from '@/components/ui';
import { usePrescriptions } from '@/features/prescriptions/context/prescriptions-provider';
import { prescriptionDateLine, prescriptionTitle } from '@/features/prescriptions/utils/format';
import { radius, spacing, useAppTheme } from '@/theme';

/** How many prescriptions show before "See all". */
const PREVIEW_COUNT = 3;

/**
 * The patient's latest prescriptions, on the Medicines tab: open one, see
 * them all, or add a new photo.
 */
export function RecentPrescriptions() {
  const { colors } = useAppTheme();
  const { state, prescriptions } = usePrescriptions();
  const recent = prescriptions.slice(0, PREVIEW_COUNT);
  const rows = recent.map((p) => (
    <SettingsRow
      key={p.id}
      icon="document-outline"
      label={prescriptionTitle(p)}
      description={prescriptionDateLine(p)}
      onPress={() => router.push({ pathname: '/prescription/[id]', params: { id: p.id } })}
    />
  ));
  if (prescriptions.length > PREVIEW_COUNT || state.status === 'error') {
    rows.push(
      <SettingsRow key="all" icon="albums-outline" label="See all prescriptions" onPress={() => router.push('/prescriptions')} />,
    );
  }

  return (
    <View style={[styles.section, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
      <View style={styles.title}>
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Ionicons name="document-text" size={18} color={colors.onPrimary} />
        </View>
        <AppText variant="heading" color="primaryDeep" style={styles.flex}>
          Your prescriptions
        </AppText>
        {prescriptions.length > 0 ? (
          <View style={[styles.count, { backgroundColor: colors.onPrimary }]}>
            <AppText variant="label" color="primaryDeep">
              {prescriptions.length} saved
            </AppText>
          </View>
        ) : null}
      </View>

      {state.status === 'loading' ? (
        <AppText variant="caption" color="textSecondary">
          Loading your prescriptions…
        </AppText>
      ) : state.status === 'error' ? (
        <AppText variant="caption" color="textSecondary">
          Your prescriptions could not be loaded. Open them to try again.
        </AppText>
      ) : recent.length === 0 ? (
        <AppText variant="caption" color="textSecondary">
          Take a photo of a prescription to keep it with your medicines and add them from it.
        </AppText>
      ) : null}

      {rows.length > 0 ? (
        <View style={[styles.list, { backgroundColor: colors.glassSurfaceStrong }]}>
          <SettingsList>{rows}</SettingsList>
        </View>
      ) : null}

      <GlassButton
        title="Add a prescription"
        variant="outline"
        size="sm"
        icon={<Ionicons name="camera-outline" size={ICON_SIZE.sm} color={colors.primary} />}
        onPress={() => router.push('/prescription/new')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Highlighted so prescriptions stand out from the medicine list above.
  section: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.xl, borderWidth: 1.5 },
  badge: { width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  count: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  list: { borderRadius: radius.lg, paddingHorizontal: spacing.md },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});

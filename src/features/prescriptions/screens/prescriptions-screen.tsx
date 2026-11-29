import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EmptyState, GlassButton, GlassHeader, ICON_SIZE, IconButton, LoadingState, Screen } from '@/components/ui';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { spacing, useAppTheme } from '@/theme';

import { PrescriptionCard } from '../components/prescription-card';
import { useScanAction } from '../components/scan-action';
import { usePrescriptions } from '../context/prescriptions-provider';


/** All saved prescriptions, newest first. */
export function PrescriptionsScreen() {
  const { openScan } = useScanAction();
  const { colors } = useAppTheme();
  const { state, prescriptions, reload } = usePrescriptions();
  const { medicines } = useMedicines();

  const header = (
    <GlassHeader
      title="Prescriptions"
      subtitle="Photos of your prescriptions"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
      right={<IconButton icon="scan" accessibilityLabel="Scan a prescription" onPress={openScan} />}
    />
  );

  let body;
  if (state.status === 'loading') {
    body = <LoadingState message="Loading your prescriptions…" />;
  } else if (state.status === 'error') {
    body = (
      <EmptyState
        tone="danger"
        icon="cloud-offline-outline"
        title="Prescriptions not available"
        message={`${state.message} Please try again.`}
        action={<GlassButton title="Try again" onPress={reload} />}
      />
    );
  } else if (prescriptions.length === 0) {
    body = (
      <EmptyState
        icon="document-text-outline"
        title="No prescriptions yet"
        message="Take a photo of a prescription to keep it safe and add its medicines to your list."
        action={
          <GlassButton
            title="Scan a prescription"
            icon={<Ionicons name="scan-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={openScan}
          />
        }
      />
    );
  } else {
    body = (
      <>
        <View style={styles.list}>
          {prescriptions.map((p) => (
            <PrescriptionCard
              key={p.id}
              prescription={p}
              linkedMedicineCount={medicines.filter((m) => m.prescriptionId === p.id).length}
              onPress={() =>
                router.push({
                  pathname: '/prescription/[id]',
                  params: { id: p.id },
                })
              }
            />
          ))}
        </View>
        <GlassButton
          title="Scan a prescription"
          icon={<Ionicons name="scan-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={openScan}
        />
      </>
    );
  }

  return <Screen header={header}>{body}</Screen>;
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
  },
});

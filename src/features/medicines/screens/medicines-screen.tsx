import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  ButtonRow,
  EmptyState,
  GlassButton,
  GlassHeader,
  GlassInput,
  ICON_SIZE,
  IconButton,
  LoadingState,
  Screen,
  SegmentedControl,
} from '@/components/ui';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { describeSchedule } from '@/features/schedules/logic/describe-schedule';
import { spacing, useAppTheme } from '@/theme';

import { MedicineCard } from '../components/medicine-card';
import { useMedicines } from '../context/medicines-provider';
import type { MedicineStatus } from '../types';

const FILTERS = [
  { value: 'active', label: 'Taking now' },
  { value: 'stopped', label: 'Stopped' },
] as const;

const openAdd = () => router.push('/medicine/new');
const openPrescriptions = () => router.push('/prescriptions');

/** Medicines tab: the patient's medicine list with search and an Active / Stopped filter. */
export function MedicinesScreen() {
  const { colors } = useAppTheme();
  const { state, medicines, reload } = useMedicines();
  const { getForMedicine } = useSchedules();
  const [filter, setFilter] = useState<MedicineStatus>('active');
  const [query, setQuery] = useState('');

  const counts = useMemo(
    () => ({
      active: medicines.filter((m) => m.status === 'active').length,
      stopped: medicines.filter((m) => m.status === 'stopped').length,
    }),
    [medicines],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return medicines.filter((m) => m.status === filter && (!q || m.name.toLowerCase().includes(q)));
  }, [medicines, filter, query]);

  const header = (
    <GlassHeader
      large
      title="Medicines"
      subtitle={state.status === 'ready' ? `${counts.active} taking now` : undefined}
      right={
        <>
          <IconButton icon="document-text-outline" accessibilityLabel="My prescriptions" onPress={openPrescriptions} />
          <IconButton icon="add" accessibilityLabel="Add a medicine" onPress={openAdd} />
        </>
      }
    />
  );

  if (state.status === 'loading') {
    return (
      <Screen header={header} edges={['top']}>
        <LoadingState message="Loading your medicines…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen header={header} edges={['top']}>
        <EmptyState
          tone="danger"
          icon="cloud-offline-outline"
          title="Medicines not available"
          message={`${state.message} Please try again.`}
          action={<GlassButton title="Try again" onPress={reload} />}
        />
      </Screen>
    );
  }

  if (medicines.length === 0) {
    return (
      <Screen header={header} edges={['top']}>
        <EmptyState
          icon="medkit-outline"
          title="No medicines yet"
          message="Add the medicines you take, using the details on your prescription or medicine box."
          action={
            <>
              <GlassButton
                title="Add your first medicine"
                icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.onPrimary} />}
                onPress={openAdd}
              />
              <GlassButton
                title="Add from a prescription"
                variant="secondary"
                icon={<Ionicons name="document-text-outline" size={ICON_SIZE.md} color={colors.primary} />}
                onPress={openPrescriptions}
              />
            </>
          }
        />
      </Screen>
    );
  }

  return (
    <Screen header={header} edges={['top']}>
      <SegmentedControl
        accessibilityLabel="Show medicines"
        options={FILTERS.map((f) => ({
          ...f,
          label: `${f.label} (${counts[f.value]})`,
        }))}
        value={filter}
        onChange={setFilter}
      />

      <GlassInput
        label="Search medicines"
        hideLabel
        placeholder="Search medicines"
        value={query}
        onChangeText={setQuery}
        leftIcon={<Ionicons name="search-outline" size={ICON_SIZE.sm} color={colors.textPlaceholder} />}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={query ? 'search-outline' : 'archive-outline'}
          title={query ? 'No matches' : filter === 'stopped' ? 'No stopped medicines' : 'No medicines being taken'}
          message={
            query
              ? `No ${filter === 'active' ? 'current' : 'stopped'} medicine matches "${query.trim()}".`
              : filter === 'stopped'
                ? 'Medicines you stop taking will be kept here for your records.'
                : 'All your medicines are marked as stopped.'
          }
          action={
            query ? (
              <GlassButton
                title="Clear search"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => setQuery('')}
              />
            ) : undefined
          }
        />
      ) : (
        <View style={styles.list}>
          {visible.map((medicine) => (
            <MedicineCard
              key={medicine.id}
              medicine={medicine}
              scheduleLine={(() => {
                const schedule = getForMedicine(medicine.id);
                return schedule ? describeSchedule(schedule) : 'No schedule yet';
              })()}
              onPress={() =>
                router.push({
                  pathname: '/medicine/[id]',
                  params: { id: medicine.id },
                })
              }
            />
          ))}
        </View>
      )}

      <ButtonRow>
        <GlassButton
          title="Add medicine"
          flex
          icon={<Ionicons name="add" size={ICON_SIZE.md} color={colors.onPrimary} />}
          onPress={openAdd}
        />
        <GlassButton
          title="Prescriptions"
          variant="secondary"
          flex
          icon={<Ionicons name="document-text-outline" size={ICON_SIZE.md} color={colors.primary} />}
          onPress={openPrescriptions}
        />
      </ButtonRow>
      <AppText variant="caption" color="textSecondary" align="center">
        Open a medicine to set its times. Carevia reminds you at those times.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
});

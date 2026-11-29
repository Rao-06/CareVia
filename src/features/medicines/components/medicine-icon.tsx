import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { radius, useAppTheme } from '@/theme';

import { MEDICINE_FORM_ICONS } from '../constants';
import type { MedicineForm, MedicineStatus } from '../types';

export interface MedicineIconProps {
  form: MedicineForm;
  status?: MedicineStatus;
  size?: number;
}

/** Rounded tile showing the medicine type. Decorative: the form is always written out as text too. */
export function MedicineIcon({ form, status = 'active', size = 48 }: MedicineIconProps) {
  const { colors } = useAppTheme();
  const active = status === 'active';

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: radius.lg,
          backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
        },
      ]}>
      <Ionicons
        name={MEDICINE_FORM_ICONS[form]}
        size={size * 0.5}
        color={active ? colors.primary : colors.textSecondary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

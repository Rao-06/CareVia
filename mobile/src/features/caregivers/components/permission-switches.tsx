import { View } from 'react-native';

import { SwitchRow } from '@/components/ui/switch-row';

import { PERMISSION_INFO, PERMISSION_ORDER } from '../constants';
import type { CarePermissionKey, CarePermissions } from '../types';

export interface PermissionSwitchesProps {
  value: CarePermissions;
  onChange: (next: CarePermissions) => void;
  disabled?: boolean;
}

/**
 * One switch per permission. "Mark doses for me" needs "See today's doses"
 * (a caregiver cannot mark doses they cannot see), so the two stay consistent.
 */
export function PermissionSwitches({ value, onChange, disabled = false }: PermissionSwitchesProps) {
  const set = (key: CarePermissionKey, on: boolean) => {
    const next = { ...value, [key]: on };
    if (key === 'recordDoses' && on) next.viewTodayDoses = true;
    if (key === 'viewTodayDoses' && !on) next.recordDoses = false;
    onChange(next);
  };

  return (
    <View>
      {PERMISSION_ORDER.map((key) => (
        <SwitchRow
          key={key}
          label={PERMISSION_INFO[key].label}
          description={PERMISSION_INFO[key].description}
          value={value[key]}
          disabled={disabled}
          onChange={(on) => set(key, on)}
        />
      ))}
    </View>
  );
}

import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

/** Name of an Ionicons glyph. Carevia uses Ionicons everywhere for a consistent icon style. */
export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Standard icon sizes. */
export const ICON_SIZE = { sm: 18, md: 20, lg: 24 } as const;

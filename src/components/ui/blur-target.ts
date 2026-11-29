import { createContext, useContext, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';

export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

/**
 * On Android, expo-blur can only blur content wrapped in a BlurTargetView.
 * `Screen` wraps the shared AppBackground in one and provides its ref here so
 * any glass surface on that screen can blur it. iOS and web do not need it.
 */
export const BlurTargetContext = createContext<BlurTargetRef | null>(null);

export function useBlurTarget(): BlurTargetRef | null {
  return useContext(BlurTargetContext);
}

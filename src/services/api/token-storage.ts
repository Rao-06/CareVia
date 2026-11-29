import * as SecureStore from 'expo-secure-store';

import type { TokenStorage } from '@/features/auth/types';

const KEY = 'carevia.session-token';
// Only readable while the phone is unlocked, and never restored onto another device from a backup.
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** Keeps the sign-in token in the phone's encrypted secure store (Keychain / Android Keystore). */
export const secureTokenStorage: TokenStorage = {
  save: (token) => SecureStore.setItemAsync(KEY, token, OPTIONS),
  load: () => SecureStore.getItemAsync(KEY, OPTIONS),
  clear: () => SecureStore.deleteItemAsync(KEY, OPTIONS),
};

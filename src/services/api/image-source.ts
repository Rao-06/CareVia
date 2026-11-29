import type { ImageProps } from 'expo-image';

import { getAccessToken, resolveApiUri } from './client';

/**
 * Props for showing a photo that may live on the Carevia server (a
 * prescription or profile picture). Server photos are private, so the sign-in
 * token is sent with the request, and they are cached in memory only — never
 * written to the phone's disk cache. Photos still on the phone are shown as-is.
 */
export function privateImage(uri: string): Pick<ImageProps, 'source' | 'cachePolicy'> {
  const resolved = resolveApiUri(uri);
  const token = getAccessToken();
  if (resolved !== uri && token) {
    return {
      source: { uri: resolved, headers: { Authorization: `Bearer ${token}` } },
      cachePolicy: 'memory',
    };
  }
  return { source: { uri: resolved } };
}

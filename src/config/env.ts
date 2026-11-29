/**
 * Typed access to environment variables.
 *
 * Only variables prefixed with EXPO_PUBLIC_ are inlined into the app bundle,
 * and they must be read as `process.env.EXPO_PUBLIC_NAME` (dot notation, no
 * destructuring) or Expo will not inline them.
 *
 * EXPO_PUBLIC_ values are visible in the compiled app, so NEVER put secrets
 * (JWT signing keys, database passwords, OCR/AI API keys) here. Those belong
 * on the backend only.
 */

function readOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export const env = {
  /**
   * Base URL of the Carevia backend (Node.js/Express), e.g.
   * http://192.168.1.20:4000 while developing. When it is not set, the app
   * runs the on-device development preview instead of the real server.
   */
  apiUrl: readOptional(process.env.EXPO_PUBLIC_API_URL),
} as const;

/**
 * Typed access to the portal's environment settings.
 *
 * Only VITE_-prefixed variables reach the browser, and anyone can read them,
 * so nothing here may be secret. Database credentials, the JWT secret and
 * API keys live in backend/.env only.
 */

function readOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export const env = {
  /**
   * Base address for API calls. Defaults to "/api", which the Vite dev server
   * forwards to the Express backend (see vite.config.ts).
   */
  apiBaseUrl: (readOptional(import.meta.env.VITE_API_BASE_URL) ?? '/api').replace(/\/+$/, ''),
} as const;

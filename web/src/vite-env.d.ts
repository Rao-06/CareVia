/**
 * Types for the VITE_ variables this app reads (see .env.example).
 * Only declare non-secret values here: they are visible in the browser.
 */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

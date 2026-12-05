import { env } from '@/config/env';

/**
 * The one place the admin portal talks to the Carevia backend.
 *
 * - Every request goes to `${env.apiBaseUrl}${path}`, which is "/api/..." by
 *   default. The Vite dev server forwards it to Express (see vite.config.ts).
 * - The backend's error shape `{ error: { code, message } }` is turned into
 *   an ApiError whose message is safe to show to an administrator.
 * - Requests time out instead of hanging forever.
 * - The browser never talks to PostgreSQL and this file never holds secrets.
 */

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when no response came back (network, timeout). */
    readonly status: number,
    /** Backend error code (e.g. "not_found"), or a client-side one: "network", "timeout", "unreachable". */
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** True when a request was cancelled by the caller (e.g. the page was left). Not an error to show. */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Fired on window when any request finds the admin session has ended. */
export const ADMIN_SIGNED_OUT_EVENT = 'carevia:admin-signed-out';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  /** Sent as a JSON body. */
  json?: unknown;
  /** Query-string values; undefined and null are left out. */
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Lets the caller cancel the request (e.g. when a component unmounts). */
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const MESSAGES = {
  network: 'The Carevia server could not be reached. Check your connection and try again.',
  timeout: 'The Carevia server took too long to answer. Please try again.',
  unreachable: 'The Carevia server is not responding. It may be stopped or restarting.',
  server: 'Something went wrong on the server. Please try again.',
} as const;

/** The full URL of an API path, e.g. for a download link. */
export function apiUrl(path: string, query?: RequestOptions['query']): string {
  const url = `${env.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}

export async function apiRequest<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  const { json, query, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  // X-Carevia-Admin: the backend refuses admin requests that change something
  // without it. A page on another site can't add it (CSRF protection).
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Carevia-Admin': '1' };
  if (json !== undefined) headers['Content-Type'] = 'application/json';

  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(apiUrl(path, query), {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
      // Same-origin only: the HttpOnly admin session cookie is never sent elsewhere.
      credentials: 'same-origin',
      signal: combined,
    });
  } catch (error) {
    // The caller cancelled: pass the AbortError through so it can be ignored.
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new ApiError(0, 'timeout', MESSAGES.timeout);
    throw new ApiError(0, 'network', MESSAGES.network);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown = null;
  let isJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      isJson = true;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const body = (data as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    if (typeof body?.code === 'string' && typeof body.message === 'string') {
      // The admin session ended (signed out elsewhere, idle too long, account
      // disabled): tell the session provider so it can show the sign-in page.
      if (response.status === 401 && body.code === 'admin_unauthorized') {
        window.dispatchEvent(new Event(ADMIN_SIGNED_OUT_EVENT));
      }
      throw new ApiError(response.status, body.code, body.message);
    }
    // A 5xx without the backend's JSON error shape did not come from Express:
    // the dev proxy (or a production web server) could not reach it.
    if (response.status >= 500 && !isJson) throw new ApiError(response.status, 'unreachable', MESSAGES.unreachable);
    throw new ApiError(response.status, 'server_error', MESSAGES.server);
  }

  if (!isJson) throw new ApiError(response.status, 'invalid_response', MESSAGES.server);
  return data as T;
}

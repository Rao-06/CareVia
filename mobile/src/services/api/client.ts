import { env } from '@/config';

/**
 * The one place the app talks to the Carevia backend.
 *
 * - The base address comes from EXPO_PUBLIC_API_URL (.env). When it is not
 *   set, the app keeps using the on-device development preview instead.
 * - The sign-in token is attached as "Authorization: Bearer …". It is kept in
 *   memory here and in the phone's secure store (see token-storage.ts) —
 *   never in plain storage.
 * - Errors come back as ApiError with a message that is safe to show patients.
 */

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The phone's time zone, sent with every request so the server plans doses in the patient's local time. */
function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

const NETWORK_MESSAGE = "We couldn't reach Carevia right now. Please check your internet connection and try again.";
const DEFAULT_TIMEOUT_MS = 20_000;

let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** True when a backend address is configured, i.e. the app uses the real server. */
export const isBackendConfigured = (): boolean => Boolean(env.apiUrl);

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Called when the server says the sign-in is no longer valid (e.g. it expired). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function baseUrl(): string {
  if (!env.apiUrl) throw new ApiError(0, 'not_configured', 'Carevia’s server address is not set up in this app.');
  return env.apiUrl.replace(/\/+$/, '');
}

/** '/prescriptions/1/photo' → 'https://api.example.com/prescriptions/1/photo'. Other URIs are returned unchanged. */
export function resolveApiUri(uri: string): string {
  return uri.startsWith('/') && env.apiUrl ? `${baseUrl()}${uri}` : uri;
}

export interface RequestOptions {
  json?: unknown;
  form?: FormData;
  /** Defaults to true: send the sign-in token. */
  auth?: boolean;
  timeoutMs?: number;
}

export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { json, form, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const timeZone = deviceTimeZone();
  if (timeZone) headers['X-Time-Zone'] = timeZone;
  let body: string | undefined;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }

  let response: { status: number; ok: boolean; text: () => Promise<string> };
  if (form) {
    response = await sendForm(method, `${baseUrl()}${path}`, headers, form, timeoutMs);
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      response = await fetch(`${baseUrl()}${path}`, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, 'network', NETWORK_MESSAGE);
    } finally {
      clearTimeout(timer);
    }
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    if (response.status === 401 && auth) unauthorizedHandler?.();
    throw new ApiError(
      response.status,
      error?.code ?? 'server_error',
      error?.message ?? 'Something went wrong on our side. Please try again.',
    );
  }
  return data as T;
}

/**
 * Sends a multipart form with React Native's XMLHttpRequest, which sets the
 * boundary itself and uploads `{ uri, name, type }` photo parts straight from
 * the phone's storage. Expo's `fetch` (the default since SDK 52) cannot send
 * those parts: it fails before anything leaves the phone.
 */
function sendForm(
  method: string,
  url: string,
  headers: Record<string, string>,
  form: FormData,
  timeoutMs: number,
): Promise<{ status: number; ok: boolean; text: () => Promise<string> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      const text = String(xhr.responseText ?? '');
      resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, text: async () => text });
    };
    const failed = () => reject(new ApiError(0, 'network', NETWORK_MESSAGE));
    xhr.onerror = failed;
    xhr.ontimeout = failed;
    xhr.onabort = failed;
    xhr.send(form);
  });
}

/** A photo from the phone, ready to be sent as the multipart field `photo`. */
export function photoFormData(uri: string, fields: Record<string, string | null> = {}): FormData {
  const form = new FormData();
  const lower = uri.toLowerCase();
  const type = lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  const name = `photo.${type.split('/')[1] === 'jpeg' ? 'jpg' : type.split('/')[1]}`;
  // React Native's FormData accepts a { uri, name, type } file descriptor.
  form.append('photo', { uri, name, type } as unknown as Blob);
  for (const [key, value] of Object.entries(fields)) if (value !== null) form.append(key, value);
  return form;
}

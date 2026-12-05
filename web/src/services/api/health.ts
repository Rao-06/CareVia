import { apiRequest } from './client';

/** Response of the backend's existing public `GET /health` route (backend/src/app.ts). */
export interface HealthResponse {
  ok: boolean;
}

/** Checks that the Express backend is running and reachable through "/api". Needs no sign-in. */
export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('GET', '/health', { signal, timeoutMs: 8_000 });
}

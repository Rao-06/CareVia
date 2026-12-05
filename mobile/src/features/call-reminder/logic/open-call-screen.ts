import { router } from 'expo-router';

/**
 * Opens the simulated call screen, unless it is already showing or was asked
 * for a moment ago (a reminder that arrives while Carevia is open and is then
 * tapped must not open it twice).
 *
 * The screen itself reports when it is showing. A request that never turns
 * into a showing screen (for example, navigation that was not ready yet)
 * only blocks others for PENDING_MS, so it can never block calls for good.
 */
export const PENDING_MS = 3000;

let showing = false;
let pendingSince: number | null = null;

export function setCallScreenShowing(value: boolean): void {
  showing = value;
  pendingSince = null;
}

export function shouldOpenCallScreen(now: number): boolean {
  if (showing) return false;
  return pendingSince === null || now - pendingSince >= PENDING_MS;
}

export function openCallScreen(doseTime: string | null, now = Date.now()): void {
  if (!shouldOpenCallScreen(now)) return;
  pendingSince = now;
  router.push({ pathname: '/call-reminder', params: doseTime ? { at: doseTime } : {} });
}

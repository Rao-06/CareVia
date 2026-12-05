import { ApiError, apiRequest } from '@/services/api';

/**
 * Verifying the signed-in patient's email address (Profile). The server
 * emails a 6-digit code; entering it marks the address as verified.
 */

/** Emails a code. Returns true when the address was already verified (nothing sent). */
export async function sendEmailVerificationCode(): Promise<boolean> {
  const r = await apiRequest<{ emailVerified: boolean }>('POST', '/auth/email-verification');
  return r.emailVerified;
}

export async function confirmEmailVerificationCode(code: string): Promise<void> {
  await apiRequest('POST', '/auth/email-verification/confirm', { json: { code } });
}

export function verificationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}

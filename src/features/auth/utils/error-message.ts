import { AuthError } from '../types';

/** Turns any thrown value into a message that is safe and friendly to show patients. */
export function toAuthErrorMessage(error: unknown): string {
  if (error instanceof AuthError) return error.message;
  return 'Something went wrong. Please try again.';
}

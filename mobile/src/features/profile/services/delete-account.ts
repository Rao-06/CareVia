import { ApiError, apiRequest } from '@/services/api';

/**
 * Deleting the signed-in person's own Carevia account (Profile). The server
 * checks the password, closes the account, signs it out everywhere, ends its
 * caregiver connections and emails a confirmation. Signing in within 10 days
 * restores the account; after that it is deleted for good.
 */
export async function deleteMyAccount(password: string): Promise<void> {
  await apiRequest('POST', '/auth/delete-account', { json: { password } });
}

export function deleteAccountErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Nothing was deleted. Please try again.';
}

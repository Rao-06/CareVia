import * as SecureStore from 'expo-secure-store';

/** The medicine ids a caregiver's phone has already seen for one person, so only new ones are announced. */
const key = (userId: string, linkId: string) => `carevia.care-known.${userId}.${linkId}`;

export async function loadKnownMedicines(userId: string, linkId: string): Promise<string[] | null> {
  const raw = await SecureStore.getItemAsync(key(userId, linkId)).catch(() => null);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

export async function saveKnownMedicines(userId: string, linkId: string, ids: string[]): Promise<void> {
  await SecureStore.setItemAsync(key(userId, linkId), JSON.stringify(ids)).catch(() => undefined);
}

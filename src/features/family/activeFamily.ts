import AsyncStorage from '@react-native-async-storage/async-storage';

/** Keep in sync with enforce_member_limit() in the database, which has the final say. */
export const MAX_FAMILIES = 3;

const key = (userId: string) => `famly.activeFamily.${userId}`;

/** The family to open: the last one used on this device, else the first the user joined. */
export function resolveActiveFamily<T extends { id: string }>(families: readonly T[], storedId: string | null | undefined): T | null {
  return families.find((f) => f.id === storedId) ?? families[0] ?? null;
}

/** Families the user owns that still have other members: ownership must move before the account can go. */
export function familiesNeedingTransfer<T extends { role: string; memberCount: number }>(families: readonly T[]): T[] {
  return families.filter((f) => f.role === 'OWNER' && f.memberCount > 1);
}

export async function loadActiveFamilyId(userId: string): Promise<string | null> {
  return AsyncStorage.getItem(key(userId)).catch(() => null);
}

export async function saveActiveFamilyId(userId: string, familyId: string): Promise<void> {
  await AsyncStorage.setItem(key(userId), familyId).catch(() => undefined);
}

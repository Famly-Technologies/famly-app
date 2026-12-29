import AsyncStorage from '@react-native-async-storage/async-storage';

// Not the old 'famly.pendingInviteCode': codes left there by users who already had a
// family were never used, and would now send them to the join screen.
export const PENDING_INVITE_KEY = 'famly.pendingInvite';

export async function takePendingInvite(): Promise<string | null> {
  try {
    const code = await AsyncStorage.getItem(PENDING_INVITE_KEY);
    return code;
  } catch {
    return null;
  }
}

export async function clearPendingInvite(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_INVITE_KEY).catch(() => undefined);
}

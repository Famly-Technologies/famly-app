import AsyncStorage from '@react-native-async-storage/async-storage';

export const PENDING_INVITE_KEY = 'famly.pendingInviteCode';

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

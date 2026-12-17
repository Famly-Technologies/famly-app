import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Opens the system share sheet. On the web the Web Share API is missing in
 * some browsers (many desktop browsers, in-app browsers) and refuses calls that
 * are not directly triggered by a tap, so the text is copied to the clipboard
 * instead and the caller tells the user to paste it. Never fails silently.
 */
export async function shareText(message: string, title?: string): Promise<ShareOutcome> {
  if (Platform.OS !== 'web') {
    try {
      const result = await Share.share({ message, title });
      return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
    } catch {
      return copyText(message);
    }
  }

  const nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator;
  const data: ShareData = { text: message, title };
  if (nav?.share && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (e) {
      // The user closed the share sheet: not an error, do not copy behind their back.
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  return copyText(message);
}

async function copyText(message: string): Promise<ShareOutcome> {
  try {
    await Clipboard.setStringAsync(message);
    return 'copied';
  } catch {
    return 'failed';
  }
}

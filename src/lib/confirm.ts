import { Alert, Platform } from 'react-native';

import { confirmStore } from './confirmStore';

/**
 * Promise-based confirmation dialog. Resolves true only when the user taps the
 * confirm button; dismissing (Android back) resolves false.
 */
export function confirmAction(options: {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
}): Promise<boolean> {
  // React Native Web's Alert.alert is a no-op. Use the in-app dialog (ConfirmHost),
  // because window.confirm can be suppressed in PWAs/embedded browsers and then
  // silently reads as cancel. window.confirm is only a fallback with no host.
  if (Platform.OS === 'web') {
    const { title, message, confirmLabel, cancelLabel, destructive } = options;
    if (confirmStore.hasHost()) return confirmStore.request({ title, message, confirmLabel, cancelLabel, destructive });
    const text = options.message ? `${options.title}\n\n${options.message}` : options.title;
    return Promise.resolve(typeof window !== 'undefined' && window.confirm(text));
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    Alert.alert(
      options.title,
      options.message,
      [
        { text: options.cancelLabel, style: 'cancel', onPress: () => done(false) },
        { text: options.confirmLabel, style: options.destructive ? 'destructive' : 'default', onPress: () => done(true) },
      ],
      { cancelable: true, onDismiss: () => done(false) },
    );
  });
}

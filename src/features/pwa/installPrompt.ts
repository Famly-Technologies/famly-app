import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * "Add to Home Screen" support for the web build (PWA).
 *
 * - Chromium (Android, desktop) fires `beforeinstallprompt`; `public/index.html`
 *   stores it on `window.__famlyInstallPrompt` because it can fire before this
 *   bundle loads. Calling `prompt()` shows the browser's own install dialog.
 * - iOS never lets a page install itself, so there we can only show the steps.
 * - Native builds are already apps: everything here reports `none`.
 */

/** Not in the DOM typings: https://developer.mozilla.org/docs/Web/API/BeforeInstallPromptEvent */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __famlyInstallPrompt?: BeforeInstallPromptEvent;
  }
  interface Navigator {
    /** iOS Safari: true when opened from the Home Screen. */
    standalone?: boolean;
  }
}

/**
 * - `none`: nothing to offer (native app, or already installed).
 * - `prompt`: the browser's install dialog is available.
 * - `ios`: iPhone/iPad, show Share → Add to Home Screen steps.
 * - `manual`: other browsers, point to the browser menu.
 */
export type InstallMode = 'none' | 'prompt' | 'ios' | 'manual';
export type InstallResult = 'accepted' | 'dismissed' | 'unavailable';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
const listeners = new Set<() => void>();
let installed = false;
let started = false;

function emit() {
  for (const l of listeners) l();
}

function isStandalone(): boolean {
  if (!isWeb) return false;
  return window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true;
}

function isIos(): boolean {
  const nav = window.navigator;
  // iPadOS 13+ reports itself as a Mac; touch support gives it away.
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.userAgent.includes('Macintosh') && nav.maxTouchPoints > 1);
}

function start() {
  if (started || !isWeb) return;
  started = true;
  window.addEventListener('famly:installable', emit);
  window.addEventListener('appinstalled', () => {
    installed = true;
    window.__famlyInstallPrompt = undefined;
    emit();
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', emit);
}

function getMode(): InstallMode {
  if (!isWeb || installed || isStandalone()) return 'none';
  if (window.__famlyInstallPrompt) return 'prompt';
  if (isIos()) return 'ios';
  return 'manual';
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const serverMode = (): InstallMode => 'none';

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, getMode, serverMode);
}

/** Shows the browser's install dialog. The event is single-use, so it is cleared afterwards. */
export async function promptInstall(): Promise<InstallResult> {
  const event = isWeb ? window.__famlyInstallPrompt : undefined;
  if (!event) return 'unavailable';
  window.__famlyInstallPrompt = undefined;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome;
}

/** Registers `public/sw.js` in production web builds (a dev service worker would cache Metro bundles). */
export function registerServiceWorker() {
  if (!isWeb || __DEV__ || !('serviceWorker' in window.navigator)) return;
  const register = () => {
    window.navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

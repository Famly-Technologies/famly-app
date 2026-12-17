/**
 * Pending in-app confirmation for the web build (see `confirmAction`).
 *
 * Browser `window.confirm` is unreliable in installed PWAs and embedded
 * browsers (it can be suppressed and then reads as "cancel"), so web shows
 * `ConfirmHost` instead. Native keeps the system Alert.
 */
export interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
}

let current: ConfirmRequest | null = null;
let hostMounted = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const confirmStore = {
  get: (): ConfirmRequest | null => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** ConfirmHost registers itself so `confirmAction` knows a dialog can be shown. */
  mountHost(): () => void {
    hostMounted += 1;
    return () => {
      hostMounted -= 1;
    };
  },
  hasHost: (): boolean => hostMounted > 0,
  request(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
    // A newer request replaces an unanswered one, which counts as cancelled.
    current?.resolve(false);
    return new Promise((resolve) => {
      current = {
        ...req,
        resolve: (ok) => {
          current = null;
          emit();
          resolve(ok);
        },
      };
      emit();
    });
  },
};

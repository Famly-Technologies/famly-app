import { useCallback, useRef, useState } from 'react';

import { useToast } from '@/components/ui';

/**
 * Wraps an async action with a busy flag, re-entrancy guard (prevents double
 * taps from submitting twice) and error toasts. Returns the action's result or
 * undefined when it failed.
 */
export function useAction() {
  const { showError } = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(
    async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      try {
        return await fn();
      } catch (error) {
        showError(error);
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [showError],
  );

  return { busy, run };
}

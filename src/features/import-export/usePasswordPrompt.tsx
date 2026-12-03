import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";

import BackupPasswordDialog, {
  type BackupPasswordMode,
} from "./components/BackupPasswordDialog";

interface PendingPrompt {
  /** Changes on every request, so a repeated prompt starts with empty fields. */
  id: number;
  options: BackupPasswordMode;
}

/**
 * Lets a screen `await` the backup password:
 *
 * ```tsx
 * const { ask, dialog } = usePasswordPrompt();
 * const password = await ask({ mode: "create" }); // string, or null if cancelled
 * return <>{...}{dialog}</>;
 * ```
 */
export default function usePasswordPrompt(): {
  ask: (options: BackupPasswordMode) => Promise<string | null>;
  dialog: ReactElement | null;
} {
  const [pending, setPending] = useState<PendingPrompt | null>(null);
  const resolverRef = useRef<((password: string | null) => void) | null>(null);
  const nextIdRef = useRef(1);

  const finish = useCallback((password: string | null) => {
    const resolve = resolverRef.current;

    resolverRef.current = null;
    setPending(null);
    resolve?.(password);
  }, []);

  const ask = useCallback((options: BackupPasswordMode) => {
    // A new question replaces an unanswered one.
    resolverRef.current?.(null);

    return new Promise<string | null>((resolve) => {
      resolverRef.current = resolve;
      nextIdRef.current += 1;
      setPending({ id: nextIdRef.current, options });
    });
  }, []);

  // Leaving the screen while the dialog is open counts as cancelling.
  useEffect(() => {
    return () => {
      resolverRef.current?.(null);
      resolverRef.current = null;
    };
  }, []);

  const dialog = pending ? (
    <BackupPasswordDialog
      key={pending.id}
      {...pending.options}
      onSubmit={finish}
      onCancel={() => finish(null)}
    />
  ) : null;

  return { ask, dialog };
}

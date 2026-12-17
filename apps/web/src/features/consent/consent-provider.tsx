"use client";

import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { syncedStorage, useLocalStorage } from "@/lib/use-local-storage";
import { CONSENT_STORAGE_KEY, type Consent, readConsent, writeConsent } from "./consent";

type ConsentContextValue = {
  /** undefined = not loaded yet (SSR / first render); null = no decision. */
  consent: Consent | null | undefined;
  decide: (analytics: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function ConsentProvider({ children }: { children: ReactNode }) {
  // undefined until hydrated: localStorage only exists in the browser.
  const [raw] = useLocalStorage(CONSENT_STORAGE_KEY);
  const consent = useMemo(
    () => (raw === undefined ? undefined : readConsent({ getItem: () => raw })),
    [raw],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const decide = useCallback((analytics: boolean) => {
    writeConsent(syncedStorage, analytics);
    setSettingsOpen(false);
  }, []);

  const value = useMemo(
    () => ({ consent, decide, settingsOpen, setSettingsOpen }),
    [consent, decide, settingsOpen],
  );
  return <ConsentContext value={value}>{children}</ConsentContext>;
}

export function useConsent() {
  const value = use(ConsentContext);
  if (!value) throw new Error("useConsent must be used inside <ConsentProvider>");
  return value;
}

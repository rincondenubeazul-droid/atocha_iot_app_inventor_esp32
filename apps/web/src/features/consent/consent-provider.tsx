"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { type Consent, readConsent, writeConsent } from "./consent";

type ConsentContextValue = {
  /** undefined = not loaded yet (SSR / first render); null = no decision. */
  consent: Consent | null | undefined;
  decide: (analytics: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
};

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    // localStorage only exists in the browser: read it after hydration.
    setConsent(readConsent(window.localStorage));
  }, []);

  const decide = useCallback((analytics: boolean) => {
    setConsent(writeConsent(window.localStorage, analytics));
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

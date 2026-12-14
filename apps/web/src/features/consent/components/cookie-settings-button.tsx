"use client";

import type { ReactNode } from "react";
import { useConsent } from "../consent-provider";

export function CookieSettingsButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { setSettingsOpen } = useConsent();
  return (
    <button type="button" className={className} onClick={() => setSettingsOpen(true)}>
      {children}
    </button>
  );
}

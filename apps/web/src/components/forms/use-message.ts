"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

/**
 * Translates message keys returned by Server Actions (`errors.*`, `validation.*`, …).
 * Unknown keys fall back to a generic error instead of showing the raw key.
 */
export function useMessage() {
  const t = useTranslations();
  return useCallback(
    (key: string | null | undefined): string | undefined => {
      if (!key) return undefined;
      const known = key as Parameters<typeof t>[0];
      return t.has(known) ? t(known) : t("errors.unexpected");
    },
    [t],
  );
}

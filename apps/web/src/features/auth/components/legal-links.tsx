"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

const linkClass = "font-medium text-foreground underline underline-offset-4";

/** Renders a message with <terms>/<privacy> tags as links that open in a new tab. */
export function LegalLinks({
  messageKey,
}: {
  messageKey: "auth.acceptLegal" | "legalGate.accept";
}) {
  const t = useTranslations();
  return t.rich(messageKey, {
    terms: (chunks) => (
      <Link href={routes.legal("terminos")} target="_blank" rel="noopener" className={linkClass}>
        {chunks}
      </Link>
    ),
    privacy: (chunks) => (
      <Link href={routes.legal("privacidad")} target="_blank" rel="noopener" className={linkClass}>
        {chunks}
      </Link>
    ),
  });
}

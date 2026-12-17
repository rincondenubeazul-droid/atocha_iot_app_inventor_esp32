"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { useConsent } from "../consent-provider";

// The settings dialog (Radix Dialog and Checkbox) loads only when opened: the banner is on
// every page, including the landing, and should not add that code to the first load.
const ConsentSettingsDialog = dynamic(() =>
  import("./consent-settings-dialog").then((m) => m.ConsentSettingsDialog),
);

/**
 * GDPR/ePrivacy banner: nothing non-essential runs before a choice, and
 * rejecting is as easy as accepting (same level, same size).
 */
export function CookieBanner() {
  const t = useTranslations("cookies");
  const { consent, decide, settingsOpen, setSettingsOpen } = useConsent();
  // Rendered on the server too (consent unknown), so it is in the first paint instead of
  // appearing after hydration; CONSENT_DECIDED_SCRIPT hides it before paint if already decided.
  const showBanner = consent == null && !settingsOpen;
  // Stays mounted after the first open so Radix can animate the close and return focus.
  const [dialogLoaded, setDialogLoaded] = useState(false);
  if (settingsOpen && !dialogLoaded) setDialogLoaded(true);

  return (
    <>
      {showBanner ? (
        <section
          aria-labelledby="cookie-banner-title"
          data-cookie-banner=""
          className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-4 shadow-lg backdrop-blur sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-md sm:rounded-lg sm:border"
        >
          <h2 id="cookie-banner-title" className="mb-1 font-semibold">
            {t("title")}
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            {t.rich("body", {
              link: (chunks) => (
                <Link href={routes.legal("cookies")} className="underline underline-offset-2">
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => decide(false)}>
              {t("rejectAll")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => decide(true)}>
              {t("acceptAll")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(true)}>
              {t("customize")}
            </Button>
          </div>
        </section>
      ) : null}
      {dialogLoaded ? (
        <ConsentSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          initialAnalytics={consent?.analytics ?? false}
          onSave={decide}
        />
      ) : null}
    </>
  );
}

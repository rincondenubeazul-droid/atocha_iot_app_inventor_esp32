"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { useConsent } from "../consent-provider";

/**
 * GDPR/ePrivacy banner: nothing non-essential runs before a choice, and
 * rejecting is as easy as accepting (same level, same size).
 */
export function CookieBanner() {
  const t = useTranslations("cookies");
  const c = useTranslations("common");
  const { consent, decide, settingsOpen, setSettingsOpen } = useConsent();
  const showBanner = consent === null && !settingsOpen;

  return (
    <>
      {showBanner ? (
        <section
          aria-labelledby="cookie-banner-title"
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
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent closeLabel={c("close")}>
          {/* DialogContent unmounts when closed, so the form starts from the saved choice each time. */}
          <ConsentSettingsForm initialAnalytics={consent?.analytics ?? false} onSave={decide} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ConsentSettingsForm({
  initialAnalytics,
  onSave,
}: {
  initialAnalytics: boolean;
  onSave: (analytics: boolean) => void;
}) {
  const t = useTranslations("cookies");
  const [analytics, setAnalytics] = useState(initialAnalytics);
  const analyticsId = useId();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("settingsTitle")}</DialogTitle>
        <DialogDescription>{t("necessaryBody")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="flex items-start gap-3">
          <Checkbox
            id={`${analyticsId}-necessary`}
            checked
            disabled
            aria-describedby={`${analyticsId}-necessary-desc`}
          />
          <div className="grid gap-1">
            <Label htmlFor={`${analyticsId}-necessary`}>{t("necessary")}</Label>
            <p id={`${analyticsId}-necessary-desc`} className="text-sm text-muted-foreground">
              {t("necessaryBody")}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Checkbox
            id={analyticsId}
            checked={analytics}
            onCheckedChange={(v) => setAnalytics(v === true)}
            aria-describedby={`${analyticsId}-desc`}
          />
          <div className="grid gap-1">
            <Label htmlFor={analyticsId}>{t("analytics")}</Label>
            <p id={`${analyticsId}-desc`} className="text-sm text-muted-foreground">
              {t("analyticsBody")}
            </p>
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={() => onSave(analytics)}>{t("save")}</Button>
      </DialogFooter>
    </>
  );
}

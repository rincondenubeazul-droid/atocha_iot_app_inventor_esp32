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

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAnalytics: boolean;
  onSave: (analytics: boolean) => void;
};

export function ConsentSettingsDialog({ open, onOpenChange, initialAnalytics, onSave }: Props) {
  const c = useTranslations("common");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={c("close")}>
        {/* DialogContent unmounts when closed, so the form starts from the saved choice each time. */}
        <ConsentSettingsForm initialAnalytics={initialAnalytics} onSave={onSave} />
      </DialogContent>
    </Dialog>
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

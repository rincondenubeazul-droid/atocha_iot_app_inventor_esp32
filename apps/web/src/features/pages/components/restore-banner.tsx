"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { restorePageAction } from "@/features/pages/actions";

export function RestoreBanner({ pageId }: { pageId: string }) {
  const t = useTranslations();
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 bg-destructive/10 px-4 py-2 text-sm text-destructive"
    >
      {t("page.archivedBanner")}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await restorePageAction({ pageId });
            if (result.ok) toast.success(t("trash.restored"));
            else toast.error(message(result.error));
          })
        }
      >
        {t("page.restore")}
      </Button>
    </div>
  );
}

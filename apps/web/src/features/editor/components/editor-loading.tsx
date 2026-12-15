"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export function EditorLoading() {
  const t = useTranslations("editor");
  return (
    <div className="grid gap-3 py-1">
      <span className="sr-only" role="status">
        {t("loading")}
      </span>
      <Skeleton className="h-5 w-11/12" />
      <Skeleton className="h-5 w-9/12" />
      <Skeleton className="h-5 w-10/12" />
    </div>
  );
}

"use client";

import { CheckIcon, CloudOffIcon, LoaderCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useEditorSession } from "@/features/editor/components/editor-session";

/** Save indicator in the page header, announced politely to screen readers. */
export function SaveStatus() {
  const t = useTranslations("editor.status");
  const { saveState, getHandle } = useEditorSession();

  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <p role="status" className="flex items-center gap-1.5 px-1">
        {saveState === "saving" ? (
          <LoaderCircleIcon aria-hidden className="size-3.5 animate-spin" />
        ) : saveState === "saved" ? (
          <CheckIcon aria-hidden className="size-3.5" />
        ) : saveState === "error" || saveState === "retrying" || saveState === "conflict" ? (
          <CloudOffIcon aria-hidden className="size-3.5 text-destructive" />
        ) : null}
        {saveState === "idle" ? null : <span>{t(saveState)}</span>}
      </p>
      {saveState === "error" || saveState === "retrying" ? (
        <Button variant="ghost" size="sm" onClick={() => getHandle()?.saveNow()}>
          {t("retry")}
        </Button>
      ) : null}
    </div>
  );
}

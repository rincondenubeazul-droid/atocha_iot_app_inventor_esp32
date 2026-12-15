"use client";

import { CheckIcon, CloudOffIcon, EyeIcon, LoaderCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { useCollabSession, useCollabSnapshot } from "@/features/editor/components/editor-session";
import { PresenceList } from "@/features/collab/components/presence-list";

/** Save and connection indicator in the page header, announced politely to screen readers. */
export function SaveStatus() {
  const t = useTranslations();
  const message = useMessage();
  const session = useCollabSession();
  const snapshot = useCollabSnapshot(session);
  if (!session || !snapshot) return null;

  const { status } = snapshot;
  const readOnly = snapshot.readOnly && snapshot.synced && status !== "offline";
  const problem = status === "offline" || status === "error" || status === "denied";
  const label = readOnly
    ? t("editor.status.readOnly")
    : status === "error" && snapshot.error
      ? message(`errors.${snapshot.error}`)
      : t(`editor.status.${status}`);

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <PresenceList peers={snapshot.peers} />
      <p role="status" className="flex items-center gap-1.5 px-1">
        {readOnly ? (
          <EyeIcon aria-hidden className="size-3.5" />
        ) : status === "saving" || status === "connecting" ? (
          <LoaderCircleIcon aria-hidden className="size-3.5 animate-spin" />
        ) : status === "saved" ? (
          <CheckIcon aria-hidden className="size-3.5" />
        ) : problem ? (
          <CloudOffIcon aria-hidden className="size-3.5 text-destructive" />
        ) : null}
        <span>{label}</span>
      </p>
      {status === "offline" ? (
        <Button variant="ghost" size="sm" onClick={() => session.reconnect()}>
          {t("editor.status.retry")}
        </Button>
      ) : null}
    </div>
  );
}

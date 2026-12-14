"use client";

import { LockIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deletePageForeverAction, restorePageAction } from "@/features/pages/actions";
import { PageIcon } from "@/features/pages/components/page-icon";
import type { TrashEntry } from "@/features/pages/queries";

export function TrashList({ entries }: { entries: TrashEntry[] }) {
  const t = useTranslations();
  const format = useFormatter();
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<TrashEntry | null>(null);

  if (entries.length === 0)
    return <p className="text-sm text-muted-foreground">{t("trash.empty")}</p>;

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(message(result.error));
    });

  return (
    <>
      <ul className="divide-y rounded-lg border">
        {entries.map((entry) => {
          const title = entry.title.trim() || t("common.untitled");
          return (
            <li key={entry.id} className="flex items-center gap-3 px-3 py-2">
              <PageIcon icon={entry.icon} />
              <div className="grid min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-sm">
                  {title}
                  {entry.isPrivate ? (
                    <>
                      <LockIcon aria-hidden className="size-3 text-muted-foreground" />
                      <span className="sr-only">{t("page.privateBadge")}</span>
                    </>
                  ) : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("trash.archivedOn", { date: format.relativeTime(new Date(entry.archivedAt)) })}
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  run(() => restorePageAction({ pageId: entry.id }), t("trash.restored"))
                }
                aria-label={`${t("trash.restore")}: ${title}`}
              >
                <RotateCcwIcon aria-hidden />
                <span className="max-sm:sr-only">{t("trash.restore")}</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={pending}
                onClick={() => setConfirming(entry)}
                aria-label={`${t("trash.deleteForever")}: ${title}`}
              >
                <Trash2Icon aria-hidden />
                <span className="max-sm:sr-only">{t("trash.deleteForever")}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("trash.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("trash.deleteConfirmBody", {
                title: confirming?.title.trim() || t("common.untitled"),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={() => {
                const entry = confirming;
                setConfirming(null);
                if (entry)
                  run(() => deletePageForeverAction({ pageId: entry.id }), t("trash.deleted"));
              }}
            >
              {t("trash.deleteForever")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

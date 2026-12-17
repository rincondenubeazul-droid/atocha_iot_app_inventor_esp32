"use client";

import { ImageIcon, SmileIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { setPageCoverAction, setPageIconAction } from "@/features/editor/actions";
import { EmojiPicker } from "@/features/editor/components/emoji-picker";
import { PageCover, randomCoverPreset } from "@/features/editor/components/page-cover";
import { uploadImage } from "@/features/files/upload";
import type { ActionResult } from "@/lib/action-state";
import { cn } from "@/lib/utils";

type Props = {
  pageId: string;
  icon: string | null;
  cover: string | null;
  readOnly: boolean;
  /** The page title (an editable textarea). */
  title: ReactNode;
  /** The page body (the block editor or a database). */
  children: ReactNode;
  /** Wider layout for full-page databases. */
  wide?: boolean;
};

/** Page layout: cover band, icon, title and body, with the icon and cover controls. */
export function PageCanvas({ pageId, icon, cover, readOnly, title, children, wide }: Props) {
  const t = useTranslations("editor");
  const message = useMessage();
  const [pending, startTransition] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [optimistic, patch] = useOptimistic(
    { icon, cover },
    (state, change: Partial<{ icon: string | null; cover: string | null }>) => ({
      ...state,
      ...change,
    }),
  );

  const report = (result: ActionResult) => {
    if (!result.ok) toast.error(message(result.error));
  };

  const changeIcon = (next: string | null) => {
    setPickerOpen(false);
    startTransition(async () => {
      patch({ icon: next });
      report(await setPageIconAction({ pageId, icon: next }));
    });
  };

  const changeCover = (next: string | null) => {
    startTransition(async () => {
      patch({ cover: next });
      report(await setPageCoverAction({ pageId, cover: next }));
    });
  };

  const uploadCover = (file: File) => {
    startTransition(async () => {
      const uploaded = await uploadImage(pageId, file);
      if (!uploaded.ok) {
        report(uploaded);
        return;
      }
      report(await setPageCoverAction({ pageId, cover: uploaded.data }));
    });
  };

  return (
    <>
      <PageCover
        cover={optimistic.cover}
        readOnly={readOnly}
        pending={pending}
        onChange={changeCover}
        onUpload={uploadCover}
      />
      <article
        className={cn(
          "mx-auto grid w-full min-w-0 gap-6 px-6 py-12",
          wide ? "max-w-6xl" : "max-w-3xl",
        )}
      >
        <div className="group/heading grid gap-2">
          {optimistic.icon ? (
            readOnly ? (
              <span aria-hidden className="text-6xl leading-none">
                {optimistic.icon}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="w-fit rounded-md p-1 text-6xl leading-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span aria-hidden>{optimistic.icon}</span>
                <span className="sr-only">{t("icon.change")}</span>
              </button>
            )
          ) : null}
          {readOnly || (optimistic.icon && optimistic.cover) ? null : (
            <div className="-ml-2 flex flex-wrap gap-1 opacity-0 transition-opacity group-hover/heading:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
              {optimistic.icon ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  disabled={pending}
                  onClick={() => setPickerOpen(true)}
                >
                  <SmileIcon aria-hidden />
                  {t("icon.add")}
                </Button>
              )}
              {optimistic.cover ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  disabled={pending}
                  onClick={() => changeCover(`preset:${randomCoverPreset()}`)}
                >
                  <ImageIcon aria-hidden />
                  {t("cover.add")}
                </Button>
              )}
            </div>
          )}
          {title}
        </div>
        {children}
      </article>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent closeLabel={t("icon.close")}>
          <DialogHeader>
            <DialogTitle>{t("icon.title")}</DialogTitle>
            <DialogDescription>{t("icon.description")}</DialogDescription>
          </DialogHeader>
          {pickerOpen ? <EmojiPicker onSelect={changeIcon} /> : null}
          {optimistic.icon ? (
            <DialogFooter>
              <Button variant="outline" onClick={() => changeIcon(null)}>
                {t("icon.remove")}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

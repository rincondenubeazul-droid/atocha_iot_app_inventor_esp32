"use client";

import { COVER_PRESETS, type CoverPreset, fileUrl, parseCover } from "@repo/editor-schema";
import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Own gradients for the preset covers (`preset:<name>` in `pages.cover_url`). */
export const COVER_PRESET_CLASSES: Record<CoverPreset, string> = {
  aurora: "bg-linear-to-br from-teal-300 via-cyan-400 to-indigo-500",
  dusk: "bg-linear-to-br from-orange-300 via-rose-400 to-purple-600",
  ocean: "bg-linear-to-br from-sky-300 via-blue-500 to-indigo-700",
  meadow: "bg-linear-to-br from-lime-200 via-emerald-400 to-teal-600",
  sand: "bg-linear-to-br from-amber-100 via-orange-200 to-amber-400",
  graphite: "bg-linear-to-br from-zinc-400 via-zinc-600 to-zinc-800",
};

export function randomCoverPreset(): CoverPreset {
  return COVER_PRESETS[Math.floor(Math.random() * COVER_PRESETS.length)]!;
}

type Props = {
  cover: string | null;
  readOnly: boolean;
  pending: boolean;
  onChange: (cover: string | null) => void;
  onUpload: (file: File) => void;
};

/** Cover band at the top of a page, with its change/remove controls. */
export function PageCover({ cover, readOnly, pending, onChange, onUpload }: Props) {
  const t = useTranslations("editor.cover");
  const parsed = parseCover(cover);
  if (!parsed) return null;

  return (
    <div className="group/cover relative h-40 w-full shrink-0 overflow-hidden bg-muted md:h-56">
      {parsed.kind === "file" ? (
        // Plain <img>: the image is served through /api/files (permission check + redirect),
        // which the image optimizer could not reach with the user's session.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fileUrl(parsed.fileId)} alt="" className="size-full object-cover" />
      ) : (
        <div aria-hidden className={cn("size-full", COVER_PRESET_CLASSES[parsed.preset])} />
      )}
      {readOnly ? null : (
        <div className="absolute right-4 bottom-3 flex gap-2 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          <CoverMenu pending={pending} onChange={onChange} onUpload={onUpload}>
            {t("change")}
          </CoverMenu>
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => onChange(null)}
            className="shadow-sm"
          >
            {t("remove")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Menu to pick a preset cover or upload an image. */
export function CoverMenu({
  children,
  pending,
  onChange,
  onUpload,
  variant = "secondary",
}: {
  children: ReactNode;
  pending: boolean;
  onChange: (cover: string) => void;
  onUpload: (file: File) => void;
  variant?: "secondary" | "ghost";
}) {
  const t = useTranslations("editor.cover");
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant={variant}
            disabled={pending}
            className={variant === "secondary" ? "shadow-sm" : "text-muted-foreground"}
          >
            <ImageIcon aria-hidden />
            {children}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>{t("presets")}</DropdownMenuLabel>
          {COVER_PRESETS.map((preset) => (
            <DropdownMenuItem key={preset} onSelect={() => onChange(`preset:${preset}`)}>
              <span
                aria-hidden
                className={cn("size-4 shrink-0 rounded-sm", COVER_PRESET_CLASSES[preset])}
              />
              {t(`preset.${preset}`)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => input.current?.click()}>{t("upload")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onUpload(file);
        }}
      />
    </>
  );
}

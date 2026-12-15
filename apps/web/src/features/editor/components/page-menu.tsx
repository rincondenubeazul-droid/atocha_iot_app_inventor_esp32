"use client";

import { DownloadIcon, EllipsisIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useEditorSession } from "@/features/editor/components/editor-session";
import { buildMarkdownExport, markdownFileName } from "@/features/editor/export";

function download(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "More actions" menu of a page (export for now). */
export function PageMenu({ title, icon }: { title: string; icon: string | null }) {
  const t = useTranslations();
  const { getHandle } = useEditorSession();

  const exportMarkdown = () => {
    const body = getHandle()?.toMarkdown();
    if (body === undefined || body === null) {
      toast.error(t("editor.export.notReady"));
      return;
    }
    const name = title.trim() || t("common.untitled");
    download(
      markdownFileName(name, t("editor.export.fallbackName")),
      buildMarkdownExport({ title: name, icon, body, origin: window.location.origin }),
    );
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm">
          <EllipsisIcon aria-hidden />
          <span className="sr-only">{t("editor.menu.label")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={exportMarkdown}>
          <DownloadIcon aria-hidden />
          {t("editor.export.markdown")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

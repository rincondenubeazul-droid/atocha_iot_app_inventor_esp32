"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { getSubpage, requestSubpage, useSubpage } from "@/features/editor/subpage-store";
import { PageIcon } from "@/features/pages/components/page-icon";
import { Link } from "@/i18n/navigation";

/** Body of a "subpage" block: a link to the child page with its current icon and title. */
export function SubpageCard({ pageId }: { pageId: string }) {
  const t = useTranslations();
  const entry = useSubpage(pageId);
  useEffect(() => {
    if (pageId) requestSubpage(pageId);
  }, [pageId]);

  if (!entry) {
    return (
      <p className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-muted-foreground">
        <PageIcon icon={null} />
        {t("editor.subpage.unavailable")}
      </p>
    );
  }
  return (
    <Link
      href={entry.href}
      className="flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <PageIcon icon={entry.icon} kind={entry.kind} />
      <span className="truncate underline decoration-muted-foreground/40 underline-offset-4">
        {entry.title.trim() || t("common.untitled")}
      </span>
      {entry.archived ? (
        <span className="shrink-0 text-xs font-normal text-muted-foreground">
          {t("editor.subpage.archived")}
        </span>
      ) : null}
    </Link>
  );
}

/** External HTML of a "subpage" block (clipboard and Markdown export): an absolute link. */
export function SubpageExport({ pageId }: { pageId: string }) {
  const t = useTranslations();
  const entry = getSubpage(pageId);
  if (!entry) return <p>{t("editor.subpage.unavailable")}</p>;
  const title = entry.title.trim() || t("common.untitled");
  return (
    <p>
      <a href={new URL(entry.href, window.location.origin).toString()}>
        {entry.icon ? `${entry.icon} ${title}` : title}
      </a>
    </p>
  );
}

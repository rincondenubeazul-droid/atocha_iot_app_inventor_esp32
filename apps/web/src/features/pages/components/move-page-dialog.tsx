"use client";

import { LockIcon, UsersIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PageIcon } from "@/features/pages/components/page-icon";
import {
  ancestorsOf,
  appendTarget,
  descendantIds,
  type MoveTarget,
  type TreePage,
} from "@/features/pages/tree";

/** Keyboard-accessible alternative to drag and drop: pick a new parent or section. */
export function MovePageDialog({
  page,
  pages,
  userId,
  onOpenChange,
  onMove,
}: {
  page: TreePage | null;
  pages: TreePage[];
  userId: string;
  onOpenChange: (open: boolean) => void;
  onMove: (target: MoveTarget) => void;
}) {
  const t = useTranslations();
  const untitled = t("common.untitled");

  const destinations = useMemo(() => {
    if (!page) return [];
    const excluded = new Set([page.id, ...descendantIds(pages, page.id)]);
    return pages
      .filter(
        (p) =>
          !excluded.has(p.id) &&
          p.id !== page.parentId &&
          (!p.privateOwnerId || p.privateOwnerId === userId),
      )
      .map((p) => ({
        page: p,
        path: ancestorsOf(pages, p.id)
          .map((a) => a.title.trim() || untitled)
          .join(" / "),
      }));
  }, [page, pages, userId, untitled]);

  const title = page ? page.title.trim() || untitled : "";
  const choose = (target: MoveTarget | null) => target && onMove(target);

  return (
    <Dialog open={page !== null} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0" closeLabel={t("common.close")}>
        <DialogTitle className="sr-only">{t("sidebar.moveToTitle", { title })}</DialogTitle>
        {page ? (
          <Command label={t("sidebar.moveToTitle", { title })}>
            <CommandInput placeholder={t("sidebar.moveToSearch")} autoFocus />
            <CommandList>
              <CommandEmpty>{t("sidebar.moveToEmpty")}</CommandEmpty>
              <CommandGroup heading={t("sidebar.sections")}>
                {page.parentId !== null || page.privateOwnerId !== null ? (
                  <CommandItem
                    value={`section-workspace ${t("sidebar.workspaceSection")}`}
                    onSelect={() =>
                      choose(
                        appendTarget(pages, userId, page.id, {
                          kind: "root",
                          section: "workspace",
                        }),
                      )
                    }
                  >
                    <UsersIcon aria-hidden className="size-4 text-muted-foreground" />
                    {t("sidebar.workspaceSection")}
                  </CommandItem>
                ) : null}
                {page.parentId !== null || page.privateOwnerId === null ? (
                  <CommandItem
                    value={`section-private ${t("sidebar.privateSection")}`}
                    onSelect={() =>
                      choose(
                        appendTarget(pages, userId, page.id, { kind: "root", section: "private" }),
                      )
                    }
                  >
                    <LockIcon aria-hidden className="size-4 text-muted-foreground" />
                    {t("sidebar.privateSection")}
                  </CommandItem>
                ) : null}
              </CommandGroup>
              <CommandGroup heading={t("sidebar.pages")}>
                {destinations.map(({ page: destination, path }) => (
                  <CommandItem
                    key={destination.id}
                    value={`${destination.id} ${destination.title} ${path}`}
                    onSelect={() =>
                      choose(
                        appendTarget(pages, userId, page.id, {
                          kind: "child",
                          parentId: destination.id,
                        }),
                      )
                    }
                  >
                    <PageIcon icon={destination.icon} kind={destination.kind} />
                    <span className="truncate">{destination.title.trim() || untitled}</span>
                    {path ? (
                      <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">
                        {path}
                      </span>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

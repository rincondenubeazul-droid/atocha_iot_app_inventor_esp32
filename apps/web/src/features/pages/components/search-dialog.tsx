"use client";

import { LockIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { type SearchResult, searchPagesAction } from "@/features/pages/actions";
import { PageIcon } from "@/features/pages/components/page-icon";
import { useRouter } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

/** Quick page search (Ctrl/Cmd + K), by title, without accents or case. */
export function SearchDialog({
  workspaceId,
  workspaceSlug,
}: {
  workspaceId: string;
  workspaceSlug: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Results are tagged with their query: loading is derived, not stored.
  const [response, setResponse] = useState<{ query: string; results: SearchResult[] } | null>(null);
  const results = response?.results ?? [];
  const loading = open && response?.query !== query;
  const request = useRef(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = ++request.current;
    const timer = setTimeout(async () => {
      const result = await searchPagesAction({ workspaceId, query: query.slice(0, 200) });
      if (id !== request.current) return;
      setResponse({ query, results: result.ok ? result.data : [] });
    }, 150);
    return () => clearTimeout(timer);
  }, [open, query, workspaceId]);

  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) setQuery("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
        {t("workspace.search")}
        <kbd
          aria-hidden
          className="ml-auto rounded border bg-background px-1.5 text-[10px] text-muted-foreground max-md:hidden"
        >
          {t("search.shortcutHint")}
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="top-[20%] translate-y-0 overflow-hidden p-0"
          closeLabel={t("common.close")}
        >
          <DialogTitle className="sr-only">{t("search.title")}</DialogTitle>
          <Command label={t("search.label")} shouldFilter={false}>
            <CommandInput
              placeholder={t("search.placeholder")}
              value={query}
              onValueChange={setQuery}
              maxLength={200}
            />
            <CommandList>
              {loading && results.length === 0 ? (
                <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                  {t("search.loading")}
                </p>
              ) : (
                <CommandEmpty>{t("search.empty")}</CommandEmpty>
              )}
              {results.length > 0 ? (
                <CommandGroup heading={query.trim() ? t("search.results") : t("search.recent")}>
                  {results.map((page) => (
                    <CommandItem
                      key={page.id}
                      value={page.id}
                      onSelect={() => {
                        onOpenChange(false);
                        router.push(routes.page(workspaceSlug, page.id));
                      }}
                    >
                      <PageIcon icon={page.icon} />
                      <span className="truncate">{page.title.trim() || t("common.untitled")}</span>
                      {page.isPrivate ? (
                        <span className="ml-auto flex items-center text-muted-foreground">
                          <LockIcon aria-hidden className="size-3.5" />
                          <span className="sr-only">{t("page.privateBadge")}</span>
                        </span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}

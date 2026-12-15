"use client";

import type { CreatablePropertyType } from "@repo/shared";
import { ArrowUpRightIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { BoardView } from "@/features/databases/components/board-view";
import { CalendarView } from "@/features/databases/components/calendar-view";
import { NewPropertyDialog } from "@/features/databases/components/property-form";
import { TableView } from "@/features/databases/components/table-view";
import { ViewTabs } from "@/features/databases/components/view-tabs";
import { ViewToolbar } from "@/features/databases/components/view-toolbar";
import {
  useDatabaseRealtime,
  useDatabaseSchema,
  useRowMutations,
  useRows,
} from "@/features/databases/hooks";
import type { DatabaseSchema } from "@/features/databases/types";
import { PageIcon } from "@/features/pages/components/page-icon";
import { Link } from "@/i18n/navigation";
import { useLocalStorage } from "@/lib/use-local-storage";
import { routes } from "@/lib/routes";

type Props = {
  databaseId: string;
  workspaceId: string;
  workspaceSlug: string;
  editable: boolean;
  /** Server-rendered schema (full-page databases). */
  initialSchema?: DatabaseSchema;
  /** Embedded in another page: shows the title with a link to the full page. */
  inline?: boolean;
};

export function DatabaseView({
  databaseId,
  workspaceId,
  workspaceSlug,
  editable,
  initialSchema,
  inline = false,
}: Props) {
  const t = useTranslations();
  const schema = useDatabaseSchema(databaseId, initialSchema);
  useDatabaseRealtime(databaseId);
  const mutations = useRowMutations(databaseId);
  const [storedView, setStoredView] = useLocalStorage(`database-view:${databaseId}`);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const [newProperty, setNewProperty] = useState<CreatablePropertyType | null>(null);

  const views = schema.data?.views ?? [];
  const view = views.find((v) => v.id === storedView) ?? views[0];
  const properties = schema.data?.properties ?? [];
  const baseQuery = {
    databaseId,
    filter: view?.config.filter ?? null,
    sorts: view?.config.sorts ?? [],
    search: deferredSearch,
  };
  const rowsQuery = useRows(
    { ...baseQuery, limit: view?.type === "board" ? 1000 : 100 },
    Boolean(view) && view?.type !== "calendar",
  );

  if (schema.isError) {
    return (
      <p role="alert" className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
        {inline ? t("database.inlineMissing") : t("database.loadError")}
      </p>
    );
  }
  if (!schema.data || !view) {
    return (
      <div className="flex h-24 items-center justify-center text-muted-foreground">
        <Loader2Icon aria-hidden className="size-5 animate-spin" />
        <span className="sr-only">{t("editor.loading")}</span>
      </div>
    );
  }

  const title = schema.data.title.trim() || t("common.untitled");
  const openPropertyDialog = (type: CreatablePropertyType) => setNewProperty(type);
  const shared = {
    databaseId,
    workspaceSlug,
    view,
    properties,
    mutations,
    editable,
  };
  const filtered = Boolean(deferredSearch) || (view.config.filter?.conditions.length ?? 0) > 0;

  return (
    <section
      aria-label={inline ? title : undefined}
      className="grid min-w-0 gap-3"
      data-database-id={databaseId}
    >
      {inline ? (
        <div className="flex items-center gap-2">
          <PageIcon icon={schema.data.icon} kind="database" />
          <h2 className="truncate text-lg font-semibold">{title}</h2>
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
            <Link href={routes.page(workspaceSlug, databaseId)}>
              <ArrowUpRightIcon aria-hidden />
              {t("database.openFullPage")}
            </Link>
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <ViewTabs
          databaseId={databaseId}
          views={views}
          activeId={view.id}
          onSelect={setStoredView}
          editable={editable}
        />
        <ViewToolbar
          databaseId={databaseId}
          view={view}
          properties={properties}
          editable={editable}
          search={search}
          onSearch={setSearch}
        />
      </div>

      {view.type === "table" ? (
        <TableView
          {...shared}
          databaseTitle={title}
          rows={rowsQuery.rows}
          onAddProperty={() => openPropertyDialog("text")}
        />
      ) : view.type === "board" ? (
        <BoardView
          {...shared}
          rows={rowsQuery.rows}
          onAddProperty={() => openPropertyDialog("select")}
        />
      ) : (
        <CalendarView
          {...shared}
          baseQuery={baseQuery}
          onAddProperty={() => openPropertyDialog("date")}
        />
      )}

      {view.type !== "calendar" ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p aria-live="polite">
            {rowsQuery.isPending
              ? null
              : rowsQuery.total === 0
                ? filtered
                  ? t("database.emptyFiltered")
                  : t("database.empty")
                : t("database.rowCount", { count: rowsQuery.total })}
          </p>
          {rowsQuery.hasNextPage ? (
            <Button
              size="sm"
              variant="outline"
              disabled={rowsQuery.isFetchingNextPage}
              onClick={() => void rowsQuery.fetchNextPage()}
            >
              {t("database.loadMore")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {newProperty ? (
        <NewPropertyDialog
          databaseId={databaseId}
          workspaceId={workspaceId}
          open
          initialType={newProperty}
          onOpenChange={(open) => !open && setNewProperty(null)}
        />
      ) : null}
    </section>
  );
}

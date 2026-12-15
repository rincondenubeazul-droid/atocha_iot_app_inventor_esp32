"use client";

import { ArrowUpRightIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EditableCell } from "@/features/databases/components/editable-cell";
import { PropertyMenu } from "@/features/databases/components/property-menu";
import { useUpdateView } from "@/features/databases/components/view-toolbar";
import type { RowMutations } from "@/features/databases/hooks";
import type { DatabaseProperty, DatabaseRow, DatabaseView } from "@/features/databases/types";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";

const DEFAULT_WIDTHS: Record<DatabaseProperty["type"], number> = {
  title: 280,
  text: 220,
  number: 120,
  select: 160,
  date: 200,
  checkbox: 90,
  relation: 220,
};

/** Visible properties of a view, title first, then by position. */
export function visibleProperties(properties: DatabaseProperty[], view: DatabaseView) {
  const hidden = new Set(view.config.hidden_properties ?? []);
  return [...properties]
    .filter((p) => p.type === "title" || !hidden.has(p.id))
    .sort((a, b) => (a.type === "title" ? -1 : b.type === "title" ? 1 : 0));
}

type Props = {
  databaseId: string;
  databaseTitle: string;
  workspaceSlug: string;
  view: DatabaseView;
  properties: DatabaseProperty[];
  rows: DatabaseRow[];
  mutations: RowMutations;
  editable: boolean;
  onAddProperty: () => void;
};

export function TableView({
  databaseId,
  databaseTitle,
  workspaceSlug,
  view,
  properties,
  rows,
  mutations,
  editable,
  onAddProperty,
}: Props) {
  const t = useTranslations();
  const updateView = useUpdateView(databaseId);
  const [created, setCreated] = useState<string | null>(null);
  const columns = visibleProperties(properties, view);
  const ordered = [...properties].sort((a, b) => (a.position < b.position ? -1 : 1));
  const neighbours = (id: string) => {
    const i = ordered.findIndex((p) => p.id === id);
    return {
      beforePreviousId: ordered[i - 2]?.id ?? null,
      previousId: ordered[i - 1]?.id ?? null,
      nextId: ordered[i + 1]?.id ?? null,
      afterNextId: ordered[i + 2]?.id ?? null,
    };
  };
  const width = (p: DatabaseProperty) => view.config.widths?.[p.id] ?? DEFAULT_WIDTHS[p.type];
  const untitled = t("common.untitled");

  const addRow = async () => {
    const result = await mutations.create();
    if (result.ok) setCreated(result.data.id);
  };

  return (
    <div className="grid gap-2">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-max min-w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">
            {databaseTitle.trim() || untitled} · {view.name}
          </caption>
          <colgroup>
            {columns.map((p) => (
              <col key={p.id} style={{ width: width(p) }} />
            ))}
            {editable ? <col style={{ width: 48 }} /> : null}
          </colgroup>
          <thead className="bg-muted/40 text-xs font-medium text-muted-foreground">
            <tr>
              {columns.map((property) => (
                <th
                  key={property.id}
                  scope="col"
                  className="border-r border-b p-0 text-left font-medium last:border-r-0"
                >
                  <PropertyMenu
                    databaseId={databaseId}
                    property={property}
                    editable={editable}
                    {...neighbours(property.id)}
                    onHide={() =>
                      void updateView(view, {
                        config: {
                          ...view.config,
                          hidden_properties: [
                            ...(view.config.hidden_properties ?? []),
                            property.id,
                          ],
                        },
                      })
                    }
                  />
                </th>
              ))}
              {editable ? (
                <th scope="col" className="border-b p-0">
                  <Button variant="ghost" size="icon-sm" className="m-1" onClick={onAddProperty}>
                    <PlusIcon aria-hidden />
                    <span className="sr-only">{t("database.addProperty")}</span>
                  </Button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const title = row.title.trim() || untitled;
              return (
                <tr key={row.id} className="group/row hover:bg-muted/30">
                  {columns.map((property) =>
                    property.type === "title" ? (
                      <th
                        key={property.id}
                        scope="row"
                        className="border-r border-b p-0 text-left font-medium"
                      >
                        <div className="flex min-w-0 items-center">
                          <EditableCell
                            property={property}
                            row={row}
                            mutations={mutations}
                            editable={editable}
                            defaultOpen={created === row.id}
                            className="flex-1"
                          />
                          <Link
                            href={routes.page(workspaceSlug, row.id)}
                            className="mr-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-sm px-1.5 text-xs text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:opacity-100"
                          >
                            <ArrowUpRightIcon aria-hidden className="size-3.5" />
                            {t("database.openRow")}
                            <span className="sr-only">«{title}»</span>
                          </Link>
                          {editable ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger className="mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:opacity-100 pointer-coarse:opacity-100">
                                <MoreHorizontalIcon aria-hidden className="size-4" />
                                <span className="sr-only">{t("database.rowMenu", { title })}</span>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => void mutations.archive(row.id)}
                                >
                                  <Trash2Icon aria-hidden />
                                  {t("database.deleteRow")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </div>
                      </th>
                    ) : (
                      <td key={property.id} className="border-r border-b p-0 align-top">
                        <EditableCell
                          property={property}
                          row={row}
                          mutations={mutations}
                          editable={editable}
                        />
                      </td>
                    ),
                  )}
                  {editable ? <td className="border-b" /> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start text-muted-foreground"
          onClick={() => void addRow()}
        >
          <PlusIcon aria-hidden />
          {t("database.newRowLabel")}
        </Button>
      ) : null}
    </div>
  );
}

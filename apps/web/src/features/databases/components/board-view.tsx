"use client";

import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { SelectColor } from "@repo/shared";
import { MoreHorizontalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NativeSelect } from "@/components/ui/native-select";
import { PropertyValue } from "@/features/databases/components/property-value";
import { SelectBadge } from "@/features/databases/components/select-badge";
import { visibleProperties } from "@/features/databases/components/table-view";
import { useUpdateView } from "@/features/databases/components/view-toolbar";
import type { RowMutations } from "@/features/databases/hooks";
import type { DatabaseProperty, DatabaseRow, DatabaseView } from "@/features/databases/types";
import { PageIcon } from "@/features/pages/components/page-icon";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const NONE = "__none";

type Column = { key: string; name: string; color: SelectColor | null; rows: DatabaseRow[] };

type Props = {
  databaseId: string;
  pageHrefPrefix: string;
  view: DatabaseView;
  properties: DatabaseProperty[];
  rows: DatabaseRow[];
  mutations: RowMutations;
  editable: boolean;
  onAddProperty: () => void;
};

export function BoardView({
  databaseId,
  pageHrefPrefix,
  view,
  properties,
  rows,
  mutations,
  editable,
  onAddProperty,
}: Props) {
  const t = useTranslations("database");
  const updateView = useUpdateView(databaseId);
  const selects = properties.filter((p) => p.type === "select");
  const group = selects.find((p) => p.id === view.config.group_by) ?? selects[0];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );
  const [dragging, setDragging] = useState<DatabaseRow | null>(null);

  if (!group) {
    return (
      <div className="grid justify-items-start gap-3 rounded-md border border-dashed p-6 text-sm">
        <p className="text-muted-foreground">{t("needSelect")}</p>
        {editable ? (
          <Button size="sm" variant="outline" onClick={onAddProperty}>
            <PlusIcon aria-hidden />
            {t("addSelectProperty")}
          </Button>
        ) : null}
      </div>
    );
  }

  const options = group.config.options ?? [];
  const columns: Column[] = [
    {
      key: NONE,
      name: t("noGroup", { property: group.name }),
      color: null,
      rows: rows.filter((r) => !options.some((o) => o.id === r.properties[group.id])),
    },
    ...options.map((o) => ({
      key: o.id,
      name: o.name,
      color: o.color,
      rows: rows.filter((r) => r.properties[group.id] === o.id),
    })),
  ];
  const cardProperties = visibleProperties(properties, view).filter(
    (p) => p.type !== "title" && p.id !== group.id,
  );

  const moveTo = (row: DatabaseRow, columnKey: string) => {
    const column = columns.find((c) => c.key === columnKey);
    const current = (row.properties[group.id] as string | undefined) ?? NONE;
    if (!column || column.key === current) return;
    const last = column.rows.at(-1);
    void mutations.move(row.id, last?.id ?? null, null, {
      propertyId: group.id,
      value: column.key === NONE ? null : column.key,
    });
  };

  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const row = rows.find((r) => r.id === event.active.id);
    if (row && event.over) moveTo(row, String(event.over.id));
  };

  return (
    <div className="grid gap-2">
      {selects.length > 1 ? (
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("groupBy")}
          <NativeSelect
            value={group.id}
            disabled={!editable}
            onChange={(e) =>
              void updateView(view, { config: { ...view.config, group_by: e.target.value } })
            }
            className="w-48"
          >
            {selects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      <DndContext
        sensors={sensors}
        onDragStart={(event) => setDragging(rows.find((r) => r.id === event.active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="flex items-start gap-3 overflow-x-auto pb-2">
          {/* The "no value" column only shows when it has cards or as a drop target while
              dragging, so on narrow screens the first visible column is a real one. The card
              menu still offers it as a destination. */}
          {columns
            .filter((c) => c.key !== NONE || c.rows.length > 0 || dragging)
            .map((column) => (
              <BoardColumn
                key={column.key}
                column={column}
                columns={columns}
                group={group}
                cardProperties={cardProperties}
                pageHrefPrefix={pageHrefPrefix}
                mutations={mutations}
                editable={editable}
                onMove={moveTo}
              />
            ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className="w-64 rounded-md border bg-popover p-2 text-sm shadow-lg">
              {dragging.title.trim() || "…"}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function BoardColumn({
  column,
  columns,
  group,
  cardProperties,
  pageHrefPrefix,
  mutations,
  editable,
  onMove,
}: {
  column: Column;
  columns: Column[];
  group: DatabaseProperty;
  cardProperties: DatabaseProperty[];
  pageHrefPrefix: string;
  mutations: RowMutations;
  editable: boolean;
  onMove: (row: DatabaseRow, columnKey: string) => void;
}) {
  const t = useTranslations("database");
  const { setNodeRef, isOver } = useDroppable({ id: column.key, disabled: !editable });
  const headingId = `board-column-${column.key}`;
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "grid w-[min(18rem,80vw)] shrink-0 gap-2 rounded-lg bg-muted/40 p-2",
        isOver && "ring-2 ring-primary/50",
      )}
    >
      <h3 id={headingId} className="flex items-center gap-2 px-1 text-sm font-medium">
        {column.color ? (
          <SelectBadge name={column.name} color={column.color} />
        ) : (
          <span className="text-muted-foreground">{column.name}</span>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">{column.rows.length}</span>
      </h3>
      <ul className="grid gap-2">
        {column.rows.map((row) => (
          <BoardCard
            key={row.id}
            row={row}
            columns={columns}
            currentKey={column.key}
            cardProperties={cardProperties}
            pageHrefPrefix={pageHrefPrefix}
            mutations={mutations}
            editable={editable}
            onMove={onMove}
          />
        ))}
      </ul>
      {editable ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-start text-muted-foreground"
          onClick={() =>
            void mutations.create(column.key === NONE ? {} : { [group.id]: column.key })
          }
        >
          <PlusIcon aria-hidden />
          {t("newRow")}
          <span className="sr-only">: {column.name}</span>
        </Button>
      ) : null}
    </section>
  );
}

function BoardCard({
  row,
  columns,
  currentKey,
  cardProperties,
  pageHrefPrefix,
  mutations,
  editable,
  onMove,
}: {
  row: DatabaseRow;
  columns: Column[];
  currentKey: string;
  cardProperties: DatabaseProperty[];
  pageHrefPrefix: string;
  mutations: RowMutations;
  editable: boolean;
  onMove: (row: DatabaseRow, columnKey: string) => void;
}) {
  const t = useTranslations();
  // Pointer only: dnd-kit's attributes (role, tabIndex, keyboard instructions) are left
  // out because the keyboard path is the card menu ("Mover a…").
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: row.id,
    disabled: !editable,
  });
  const title = row.title.trim() || t("common.untitled");

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn(
        "group/card grid gap-1.5 rounded-md border bg-card p-2 text-sm shadow-xs",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-start gap-1">
        <Link
          href={`${pageHrefPrefix}${row.id}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <PageIcon icon={row.icon} />
          <span className="truncate">{title}</span>
        </Link>
        {editable ? (
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              <MoreHorizontalIcon aria-hidden className="size-4" />
              <span className="sr-only">{t("database.rowMenu", { title })}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("database.moveCard", { title })}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={currentKey} onValueChange={(key) => onMove(row, key)}>
                {columns.map((column) => (
                  <DropdownMenuRadioItem key={column.key} value={column.key}>
                    {column.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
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
      {cardProperties.map((property) => (
        <CardValue key={property.id} property={property} row={row} />
      ))}
    </li>
  );
}

function CardValue({ property, row }: { property: DatabaseProperty; row: DatabaseRow }) {
  const value = <PropertyValue property={property} row={row} />;
  const empty =
    property.type === "relation"
      ? (row.relations[property.id] ?? []).length === 0
      : row.properties[property.id] === undefined || row.properties[property.id] === null;
  if (empty) return null;
  return (
    <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <span className="sr-only">{property.name}: </span>
      <span className="min-w-0 text-foreground">{value}</span>
    </div>
  );
}

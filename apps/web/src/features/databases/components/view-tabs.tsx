"use client";

import { VIEW_TYPES, type ViewType } from "@repo/shared";
import {
  CalendarDaysIcon,
  ChevronDownIcon,
  KanbanSquareIcon,
  PencilIcon,
  PlusIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Input } from "@/components/ui/input";
import { createViewAction, deleteViewAction } from "@/features/databases/actions";
import { useSchemaAction } from "@/features/databases/hooks";
import { useUpdateView } from "@/features/databases/components/view-toolbar";
import type { DatabaseView } from "@/features/databases/types";
import { cn } from "@/lib/utils";

export const VIEW_ICONS = {
  table: TableIcon,
  board: KanbanSquareIcon,
  calendar: CalendarDaysIcon,
} as const satisfies Record<ViewType, unknown>;

type Props = {
  databaseId: string;
  views: DatabaseView[];
  activeId: string;
  onSelect: (id: string) => void;
  editable: boolean;
};

/** View switcher: one button per view, plus the active view's menu and "add view". */
export function ViewTabs({ databaseId, views, activeId, onSelect, editable }: Props) {
  const t = useTranslations("database");
  const runSchema = useSchemaAction(databaseId);
  const updateView = useUpdateView(databaseId);
  const [renaming, setRenaming] = useState<DatabaseView | null>(null);
  const active = views.find((v) => v.id === activeId);

  const addView = async (type: ViewType) => {
    const result = await runSchema(() =>
      createViewAction({ databaseId, name: t(`viewTypes.${type}`), type }),
    );
    if (result.ok) onSelect(result.data.id);
  };

  return (
    <nav aria-label={t("views")} className="flex min-w-0 flex-wrap items-center gap-1">
      <ul className="flex min-w-0 flex-wrap items-center gap-1">
        {views.map((view) => {
          const Icon = VIEW_ICONS[view.type];
          const current = view.id === activeId;
          return (
            <li key={view.id}>
              <button
                type="button"
                aria-pressed={current}
                onClick={() => onSelect(view.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  current ? "bg-accent font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                <Icon aria-hidden className="size-4" />
                <span className="max-w-40 truncate">{view.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {editable && active ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm">
              <ChevronDownIcon aria-hidden />
              <span className="sr-only">{t("viewMenu", { name: active.name })}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => setRenaming(active)}>
              <PencilIcon aria-hidden />
              {t("renameView")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("changeLayout")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={active.type}
              onValueChange={(type) => void updateView(active, { type: type as ViewType })}
            >
              {VIEW_TYPES.map((type) => (
                <DropdownMenuRadioItem key={type} value={type}>
                  {t(`viewTypes.${type}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {views.length > 1 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={async () => {
                    const result = await runSchema(() => deleteViewAction({ viewId: active.id }));
                    if (result.ok) onSelect(views.find((v) => v.id !== active.id)?.id ?? "");
                  }}
                >
                  <Trash2Icon aria-hidden />
                  {t("deleteView")}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {editable ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              <PlusIcon aria-hidden />
              {t("addView")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {VIEW_TYPES.map((type) => {
              const Icon = VIEW_ICONS[type];
              return (
                <DropdownMenuItem key={type} onSelect={() => void addView(type)}>
                  <Icon aria-hidden />
                  {t(`viewTypes.${type}`)}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {renaming ? (
        <RenameViewDialog
          view={renaming}
          databaseId={databaseId}
          onClose={() => setRenaming(null)}
        />
      ) : null}
    </nav>
  );
}

function RenameViewDialog({
  view,
  databaseId,
  onClose,
}: {
  view: DatabaseView;
  databaseId: string;
  onClose: () => void;
}) {
  const t = useTranslations("database");
  const id = useId();
  const updateView = useUpdateView(databaseId);
  const [name, setName] = useState(view.name);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const result = await updateView(view, { name: name.trim() });
    if (result.ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("renameView")}</DialogTitle>
          <DialogDescription className="sr-only">{view.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
              {t("viewName")}
            </label>
            <Input
              id={id}
              autoFocus
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit">{t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { CONVERTIBLE_PROPERTY_TYPES } from "@repo/shared";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  CircleDotIcon,
  EyeOffIcon,
  HashIcon,
  LinkIcon,
  ListIcon,
  PencilIcon,
  RefreshCwIcon,
  TextIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  changePropertyTypeAction,
  deletePropertyAction,
  movePropertyAction,
  updatePropertyAction,
} from "@/features/databases/actions";
import { EditOptionsDialog } from "@/features/databases/components/property-form";
import { useSchemaAction } from "@/features/databases/hooks";
import type { DatabaseProperty } from "@/features/databases/types";

export const PROPERTY_ICONS = {
  title: TypeIcon,
  text: TextIcon,
  number: HashIcon,
  select: CircleDotIcon,
  date: CalendarIcon,
  checkbox: CheckSquareIcon,
  relation: LinkIcon,
} as const;

export function PropertyIcon({ type }: { type: DatabaseProperty["type"] }) {
  const Icon = PROPERTY_ICONS[type] ?? ListIcon;
  return <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;
}

type Props = {
  databaseId: string;
  property: DatabaseProperty;
  /** Neighbours in the current column order (for keyboard reordering). */
  previousId: string | null;
  beforePreviousId: string | null;
  nextId: string | null;
  afterNextId: string | null;
  editable: boolean;
  onHide?: () => void;
};

/** Column header: property name plus a menu with its actions. */
export function PropertyMenu({
  databaseId,
  property,
  previousId,
  beforePreviousId,
  nextId,
  afterNextId,
  editable,
  onHide,
}: Props) {
  const t = useTranslations("database");
  const runSchema = useSchemaAction(databaseId);
  const [dialog, setDialog] = useState<"rename" | "type" | "options" | "delete" | null>(null);
  const isTitle = property.type === "title";

  const label = (
    <span className="flex min-w-0 items-center gap-1.5">
      <PropertyIcon type={property.type} />
      <span className="truncate">{property.name}</span>
    </span>
  );
  if (!editable) return <span className="flex h-9 items-center px-2">{label}</span>;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex h-9 w-full min-w-0 items-center justify-between gap-1 px-2 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          {label}
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">{t("propertyMenu", { name: property.name })}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => setDialog("rename")}>
            <PencilIcon aria-hidden />
            {t("renameProperty")}
          </DropdownMenuItem>
          {property.type === "select" ? (
            <DropdownMenuItem onSelect={() => setDialog("options")}>
              <CircleDotIcon aria-hidden />
              {t("editOptions")}
            </DropdownMenuItem>
          ) : null}
          {!isTitle ? (
            <DropdownMenuItem onSelect={() => setDialog("type")}>
              <RefreshCwIcon aria-hidden />
              {t("changeType")}
            </DropdownMenuItem>
          ) : null}
          {onHide && !isTitle ? (
            <DropdownMenuItem onSelect={onHide}>
              <EyeOffIcon aria-hidden />
              {t("hideProperty")}
            </DropdownMenuItem>
          ) : null}
          {previousId ? (
            <DropdownMenuItem
              onSelect={() =>
                void runSchema(() =>
                  movePropertyAction({
                    propertyId: property.id,
                    beforeId: beforePreviousId,
                    afterId: previousId,
                  }),
                )
              }
            >
              <ArrowLeftIcon aria-hidden />
              {t("moveLeft")}
            </DropdownMenuItem>
          ) : null}
          {nextId ? (
            <DropdownMenuItem
              onSelect={() =>
                void runSchema(() =>
                  movePropertyAction({
                    propertyId: property.id,
                    beforeId: nextId,
                    afterId: afterNextId,
                  }),
                )
              }
            >
              <ArrowRightIcon aria-hidden />
              {t("moveRight")}
            </DropdownMenuItem>
          ) : null}
          {!isTitle ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                <Trash2Icon aria-hidden />
                {t("deleteProperty")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === "rename" ? (
        <RenamePropertyDialog
          databaseId={databaseId}
          property={property}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "type" ? (
        <ChangeTypeDialog
          databaseId={databaseId}
          property={property}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "options" ? (
        <EditOptionsDialog
          databaseId={databaseId}
          property={property}
          open
          onOpenChange={(open) => !open && setDialog(null)}
        />
      ) : null}
      <AlertDialog open={dialog === "delete"} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deletePropertyTitle", { name: property.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deletePropertyBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void runSchema(() => deletePropertyAction({ propertyId: property.id }))
              }
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function RenamePropertyDialog({
  databaseId,
  property,
  onClose,
}: {
  databaseId: string;
  property: DatabaseProperty;
  onClose: () => void;
}) {
  const t = useTranslations("database");
  const id = useId();
  const runSchema = useSchemaAction(databaseId);
  const [name, setName] = useState(property.name);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const result = await runSchema(() =>
      updatePropertyAction({ propertyId: property.id, name: name.trim() }),
    );
    if (result.ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("renameProperty")}</DialogTitle>
          <DialogDescription className="sr-only">{property.name}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
              {t("propertyName")}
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

function ChangeTypeDialog({
  databaseId,
  property,
  onClose,
}: {
  databaseId: string;
  property: DatabaseProperty;
  onClose: () => void;
}) {
  const t = useTranslations("database");
  const id = useId();
  const runSchema = useSchemaAction(databaseId);
  const [type, setType] = useState<(typeof CONVERTIBLE_PROPERTY_TYPES)[number]>(
    (CONVERTIBLE_PROPERTY_TYPES as readonly string[]).includes(property.type)
      ? (property.type as (typeof CONVERTIBLE_PROPERTY_TYPES)[number])
      : "text",
  );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await runSchema(() =>
      changePropertyTypeAction({ propertyId: property.id, type }),
    );
    if (result.ok) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("changeType")}</DialogTitle>
          <DialogDescription>{t("changeTypeHint")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
              {t("propertyType")}
            </label>
            <NativeSelect
              id={id}
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
            >
              {CONVERTIBLE_PROPERTY_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`propertyTypes.${value}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={type === property.type}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

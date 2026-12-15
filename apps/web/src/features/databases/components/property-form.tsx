"use client";

import {
  CREATABLE_PROPERTY_TYPES,
  type CreatablePropertyType,
  NUMBER_FORMATS,
  type NumberFormat,
  SELECT_COLORS,
  type SelectOption,
} from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { createPropertyAction, updatePropertyAction } from "@/features/databases/actions";
import { fetchDatabases } from "@/features/databases/client";
import { SelectBadge } from "@/features/databases/components/select-badge";
import { useSchemaAction } from "@/features/databases/hooks";
import type { DatabaseProperty } from "@/features/databases/types";

const newOptionId = () => crypto.randomUUID().slice(0, 8);

/** Editable list of select options (name and colour). */
export function OptionsEditor({
  options,
  onChange,
}: {
  options: SelectOption[];
  onChange: (options: SelectOption[]) => void;
}) {
  const t = useTranslations("database");
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim();
    if (!name || options.length >= 100) return;
    onChange([
      ...options,
      { id: newOptionId(), name, color: SELECT_COLORS[(options.length % 9) + 1] ?? "default" },
    ]);
    setDraft("");
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{t("options")}</legend>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noOptions")}</p>
      ) : (
        <ul className="grid gap-1">
          {options.map((option, index) => (
            <li key={option.id} className="flex items-center gap-2">
              <Input
                aria-label={t("optionName")}
                value={option.name}
                maxLength={100}
                onChange={(e) =>
                  onChange(
                    options.map((o, i) => (i === index ? { ...o, name: e.target.value } : o)),
                  )
                }
                className="h-8"
              />
              <NativeSelect
                aria-label={t("optionColor", { name: option.name })}
                value={option.color}
                onChange={(e) =>
                  onChange(
                    options.map((o, i) =>
                      i === index ? { ...o, color: e.target.value as SelectOption["color"] } : o,
                    ),
                  )
                }
                className="w-32 shrink-0"
              >
                {SELECT_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {t(`colors.${color}`)}
                  </option>
                ))}
              </NativeSelect>
              <SelectBadge name={option.name || "·"} color={option.color} className="w-16" />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => onChange(options.filter((_, i) => i !== index))}
              >
                <XIcon aria-hidden />
                <span className="sr-only">{t("removeOption", { name: option.name })}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          aria-label={t("optionName")}
          placeholder={t("optionName")}
          value={draft}
          maxLength={100}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className="h-8"
        />
        <Button type="button" size="sm" variant="outline" onClick={add}>
          <PlusIcon aria-hidden />
          {t("addOption")}
        </Button>
      </div>
    </fieldset>
  );
}

/** Dialog to add a property (name, type and its configuration). */
export function NewPropertyDialog({
  databaseId,
  workspaceId,
  open,
  onOpenChange,
  initialType = "text",
  onCreated,
}: {
  databaseId: string;
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType?: CreatablePropertyType;
  onCreated?: (id: string) => void;
}) {
  const t = useTranslations("database");
  const tCommon = useTranslations("common");
  const id = useId();
  const runSchema = useSchemaAction(databaseId);
  const [name, setName] = useState("");
  const [type, setType] = useState<CreatablePropertyType>(initialType);
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [format, setFormat] = useState<NumberFormat>("number");
  const [target, setTarget] = useState("");
  const [pending, setPending] = useState(false);
  const databases = useQuery({
    queryKey: ["databases", workspaceId],
    queryFn: () => fetchDatabases(workspaceId),
    enabled: open && type === "relation",
  });

  const config =
    type === "select"
      ? { options: options.filter((o) => o.name.trim() !== "") }
      : type === "number"
        ? { format }
        : type === "relation"
          ? { target_database_id: target }
          : {};
  const valid = name.trim() !== "" && (type !== "relation" || target !== "");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || pending) return;
    setPending(true);
    const result = await runSchema(() =>
      createPropertyAction({ databaseId, name: name.trim(), type, config }),
    );
    setPending(false);
    if (result.ok) {
      onOpenChange(false);
      setName("");
      setOptions([]);
      onCreated?.(result.data.id);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("newProperty")}</DialogTitle>
          <DialogDescription className="sr-only">{t("addProperty")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">
              {t("propertyName")}
            </label>
            <Input
              id={`${id}-name`}
              autoFocus
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-type`} className="text-sm font-medium">
              {t("propertyType")}
            </label>
            <NativeSelect
              id={`${id}-type`}
              value={type}
              onChange={(e) => setType(e.target.value as CreatablePropertyType)}
            >
              {CREATABLE_PROPERTY_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`propertyTypes.${value}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          {type === "select" ? <OptionsEditor options={options} onChange={setOptions} /> : null}
          {type === "number" ? (
            <div className="grid gap-1.5">
              <label htmlFor={`${id}-format`} className="text-sm font-medium">
                {t("numberFormat")}
              </label>
              <NativeSelect
                id={`${id}-format`}
                value={format}
                onChange={(e) => setFormat(e.target.value as NumberFormat)}
              >
                {NUMBER_FORMATS.map((value) => (
                  <option key={value} value={value}>
                    {t(`numberFormats.${value}`)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          {type === "relation" ? (
            <div className="grid gap-1.5">
              <label htmlFor={`${id}-target`} className="text-sm font-medium">
                {t("relationTarget")}
              </label>
              <NativeSelect
                id={`${id}-target`}
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">{t("chooseDatabase")}</option>
                {(databases.data ?? []).map((db) => (
                  <option key={db.id} value={db.id}>
                    {db.icon ? `${db.icon} ` : ""}
                    {db.title.trim() || tCommon("untitled")}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!valid || pending}>
              {t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Dialog to edit the options of an existing select property. */
export function EditOptionsDialog({
  databaseId,
  property,
  open,
  onOpenChange,
}: {
  databaseId: string;
  property: DatabaseProperty;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("database");
  const runSchema = useSchemaAction(databaseId);
  const [options, setOptions] = useState<SelectOption[]>(property.config.options ?? []);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    const result = await runSchema(() =>
      updatePropertyAction({
        propertyId: property.id,
        config: { options: options.filter((o) => o.name.trim() !== "") },
      }),
    );
    setPending(false);
    if (result.ok) onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{property.name}</DialogTitle>
          <DialogDescription>{t("editOptions")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <OptionsEditor options={options} onChange={setOptions} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

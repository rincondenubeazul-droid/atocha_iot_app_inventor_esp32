"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PropertyValue, propertyValueText } from "@/features/databases/components/property-value";
import { ValueEditor } from "@/features/databases/components/value-editor";
import type { RowMutations } from "@/features/databases/hooks";
import type { DatabaseProperty, DatabaseRow } from "@/features/databases/types";
import { cn } from "@/lib/utils";

type Props = {
  property: DatabaseProperty;
  row: DatabaseRow;
  mutations: RowMutations;
  editable: boolean;
  className?: string;
  /** Open the editor on mount (a row that was just created). */
  defaultOpen?: boolean;
};

/**
 * A value that opens its editor in a popover. The accessible name is the visible
 * value preceded by "<property> de «<row>»" in screen-reader-only text.
 */
export function EditableCell({
  property,
  row,
  mutations,
  editable,
  className,
  defaultOpen,
}: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const rowTitle = row.title.trim() || t("common.untitled");
  const label = t("database.editCell", { property: property.name, row: rowTitle });

  if (property.type === "checkbox") {
    return (
      <span className={cn("flex min-h-9 items-center px-2", className)}>
        <Checkbox
          aria-label={label}
          checked={row.properties[property.id] === true}
          disabled={!editable}
          onCheckedChange={(checked) =>
            void mutations.setValue(row.id, property.id, checked === true)
          }
          className="size-5"
        />
      </span>
    );
  }

  const text = propertyValueText(property, row, locale, {
    checked: t("database.checked"),
    unchecked: t("database.unchecked"),
    untitled: t("common.untitled"),
  });
  const content = (
    <>
      <span className="sr-only">{label}: </span>
      <PropertyValue property={property} row={row} />
      {text === "" ? (
        <span className="text-muted-foreground/70 sr-only">{t("database.emptyValue")}</span>
      ) : null}
    </>
  );
  const base = cn(
    "flex min-h-9 w-full min-w-0 items-center px-2 py-1.5 text-left text-sm",
    className,
  );

  if (!editable) return <div className={base}>{content}</div>;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          base,
          "rounded-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        )}
      >
        {content}
      </PopoverTrigger>
      <PopoverContent
        className={property.type === "relation" || property.type === "text" ? "w-80" : "w-64"}
        aria-label={label}
      >
        {open ? (
          <ValueEditor
            property={property}
            row={row}
            mutations={mutations}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

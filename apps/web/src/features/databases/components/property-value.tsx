"use client";

import { CheckIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { SelectBadge } from "@/features/databases/components/select-badge";
import { formatDateValue, formatNumber } from "@/features/databases/format";
import { asDateValue, type DatabaseProperty, type DatabaseRow } from "@/features/databases/types";
import { PageIcon } from "@/features/pages/components/page-icon";

/** Read-only rendering of a row value. Returns null when the value is empty. */
export function PropertyValue({ property, row }: { property: DatabaseProperty; row: DatabaseRow }) {
  const t = useTranslations();
  const locale = useLocale();
  const raw = row.properties[property.id];

  switch (property.type) {
    case "title":
      return row.title.trim() ? <span className="truncate">{row.title}</span> : null;
    case "text":
      return typeof raw === "string" && raw !== "" ? (
        <span className="line-clamp-3 break-words whitespace-pre-wrap">{raw}</span>
      ) : null;
    case "number":
      return typeof raw === "number" ? (
        <span className="tabular-nums">{formatNumber(raw, property.config.format, locale)}</span>
      ) : null;
    case "select": {
      const option = property.config.options?.find((o) => o.id === raw);
      return option ? <SelectBadge name={option.name} color={option.color} /> : null;
    }
    case "date": {
      const value = asDateValue(raw);
      return value ? <span>{formatDateValue(value, locale)}</span> : null;
    }
    case "checkbox":
      return raw === true ? (
        <span className="inline-flex items-center gap-1">
          <CheckIcon aria-hidden className="size-4" />
          <span className="sr-only">{t("database.checked")}</span>
        </span>
      ) : null;
    case "relation": {
      const targets = row.relations[property.id] ?? [];
      return targets.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {targets.map((target) => (
            <span
              key={target.id}
              className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs"
            >
              <PageIcon icon={target.icon} />
              <span className="truncate">{target.title.trim() || t("common.untitled")}</span>
            </span>
          ))}
        </span>
      ) : null;
    }
  }
}

/** Plain text of a value, for accessible names. */
export function propertyValueText(
  property: DatabaseProperty,
  row: DatabaseRow,
  locale: string,
  labels: { checked: string; unchecked: string; untitled: string },
): string {
  const raw = row.properties[property.id];
  switch (property.type) {
    case "title":
      return row.title.trim();
    case "text":
      return typeof raw === "string" ? raw : "";
    case "number":
      return typeof raw === "number" ? formatNumber(raw, property.config.format, locale) : "";
    case "select":
      return property.config.options?.find((o) => o.id === raw)?.name ?? "";
    case "date": {
      const value = asDateValue(raw);
      return value ? formatDateValue(value, locale) : "";
    }
    case "checkbox":
      return raw === true ? labels.checked : labels.unchecked;
    case "relation":
      return (row.relations[property.id] ?? [])
        .map((r) => r.title.trim() || labels.untitled)
        .join(", ");
  }
}

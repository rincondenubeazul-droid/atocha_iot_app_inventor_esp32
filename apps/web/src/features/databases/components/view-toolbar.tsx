"use client";

import {
  FILTER_OPERATORS,
  type FilterCondition,
  type FilterOperator,
  VALUELESS_OPERATORS,
  type ViewConfig,
} from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpDownIcon,
  EyeIcon,
  EyeOffIcon,
  FilterIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateViewAction } from "@/features/databases/actions";
import { PropertyIcon } from "@/features/databases/components/property-menu";
import {
  databaseKeys,
  type DatabaseProperty,
  type DatabaseSchema,
  type DatabaseView,
} from "@/features/databases/types";

/** Updates a view's config optimistically (shared by every open view of the database). */
export function useUpdateView(databaseId: string) {
  const queryClient = useQueryClient();
  const message = useMessage();
  return useCallback(
    async (
      view: DatabaseView,
      patch: Partial<Pick<DatabaseView, "name" | "type">> & {
        config?: ViewConfig;
      },
    ) => {
      const key = databaseKeys.schema(databaseId);
      const previous = queryClient.getQueryData<DatabaseSchema>(key);
      queryClient.setQueryData<DatabaseSchema>(key, (schema) =>
        schema
          ? {
              ...schema,
              views: schema.views.map((v) => (v.id === view.id ? { ...v, ...patch } : v)),
            }
          : schema,
      );
      const result = await updateViewAction({ viewId: view.id, ...patch });
      if (!result.ok) {
        queryClient.setQueryData(key, previous);
        toast.error(message(result.error));
      }
      void queryClient.invalidateQueries({ queryKey: key });
      return result;
    },
    [databaseId, message, queryClient],
  );
}

type ToolbarProps = {
  databaseId: string;
  view: DatabaseView;
  properties: DatabaseProperty[];
  editable: boolean;
  search: string;
  onSearch: (value: string) => void;
};

export function ViewToolbar({
  databaseId,
  view,
  properties,
  editable,
  search,
  onSearch,
}: ToolbarProps) {
  const t = useTranslations("database");
  return (
    <div className="flex flex-wrap items-center gap-1">
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t("search")}
          aria-label={t("searchLabel")}
          maxLength={200}
          className="h-8 w-40 pl-7 text-sm"
        />
      </div>
      <FilterPopover
        databaseId={databaseId}
        view={view}
        properties={properties}
        editable={editable}
      />
      <SortPopover
        databaseId={databaseId}
        view={view}
        properties={properties}
        editable={editable}
      />
      {view.type !== "calendar" ? (
        <PropertiesPopover
          databaseId={databaseId}
          view={view}
          properties={properties}
          editable={editable}
        />
      ) : null}
    </div>
  );
}

function defaultValue(property: DatabaseProperty, op: FilterOperator): FilterCondition["value"] {
  if (VALUELESS_OPERATORS.includes(op)) return null;
  switch (property.type) {
    case "checkbox":
      return true;
    case "number":
      return 0;
    case "select":
      return property.config.options?.[0]?.id ?? null;
    case "date":
      return "today";
    default:
      return "";
  }
}

function FilterPopover({
  databaseId,
  view,
  properties,
  editable,
}: Omit<ToolbarProps, "search" | "onSearch">) {
  const t = useTranslations("database");
  const updateView = useUpdateView(databaseId);
  const filter = view.config.filter ?? { op: "and" as const, conditions: [] };
  const conditions = filter.conditions.filter((c) => properties.some((p) => p.id === c.property));
  const setFilter = (next: typeof filter) =>
    void updateView(view, {
      config: { ...view.config, filter: next.conditions.length > 0 ? next : null },
    });
  const filterable = properties;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant={conditions.length > 0 ? "secondary" : "ghost"}>
          <FilterIcon aria-hidden />
          {conditions.length > 0 ? t("filterCount", { count: conditions.length }) : t("filter")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(36rem,calc(100vw-2rem))]" aria-label={t("filterTitle")}>
        <div className="grid gap-3">
          <h3 className="text-sm font-medium">{t("filterTitle")}</h3>
          {conditions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noFilters")}</p>
          ) : (
            <>
              {conditions.length > 1 ? (
                <label className="flex items-center gap-2 text-sm">
                  {t("filterMatch")}
                  <NativeSelect
                    value={filter.op}
                    disabled={!editable}
                    onChange={(e) =>
                      setFilter({ ...filter, op: e.target.value as "and" | "or", conditions })
                    }
                    className="w-48"
                  >
                    <option value="and">{t("matchAll")}</option>
                    <option value="or">{t("matchAny")}</option>
                  </NativeSelect>
                </label>
              ) : null}
              <ul className="grid gap-2">
                {conditions.map((condition, index) => (
                  <ConditionRow
                    key={`${condition.property}-${index}`}
                    condition={condition}
                    properties={filterable}
                    editable={editable}
                    onChange={(next) =>
                      setFilter({
                        ...filter,
                        conditions: conditions.map((c, i) => (i === index ? next : c)),
                      })
                    }
                    onRemove={() =>
                      setFilter({ ...filter, conditions: conditions.filter((_, i) => i !== index) })
                    }
                  />
                ))}
              </ul>
            </>
          )}
          {editable && conditions.length < 20 && filterable[0] ? (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                const property = filterable[0] as DatabaseProperty;
                const op = FILTER_OPERATORS[property.type][0] as FilterOperator;
                setFilter({
                  ...filter,
                  conditions: [
                    ...conditions,
                    { property: property.id, op, value: defaultValue(property, op) },
                  ],
                });
              }}
            >
              <PlusIcon aria-hidden />
              {t("addFilter")}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ConditionRow({
  condition,
  properties,
  editable,
  onChange,
  onRemove,
}: {
  condition: FilterCondition;
  properties: DatabaseProperty[];
  editable: boolean;
  onChange: (next: FilterCondition) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("database");
  const property = properties.find((p) => p.id === condition.property) as DatabaseProperty;
  const operators = FILTER_OPERATORS[property.type] as readonly FilterOperator[];
  const needsValue = !VALUELESS_OPERATORS.includes(condition.op);
  const value = condition.value;

  return (
    <li className="flex flex-wrap items-center gap-2">
      <NativeSelect
        aria-label={t("filterProperty")}
        value={property.id}
        disabled={!editable}
        onChange={(e) => {
          const next = properties.find((p) => p.id === e.target.value) as DatabaseProperty;
          const op = FILTER_OPERATORS[next.type][0] as FilterOperator;
          onChange({ property: next.id, op, value: defaultValue(next, op) });
        }}
        className="w-40"
      >
        {properties.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect
        aria-label={t("filterOperator")}
        value={condition.op}
        disabled={!editable}
        onChange={(e) => {
          const op = e.target.value as FilterOperator;
          onChange({
            ...condition,
            op,
            value: VALUELESS_OPERATORS.includes(op) ? null : (value ?? defaultValue(property, op)),
          });
        }}
        className="w-44"
      >
        {operators.map((op) => (
          <option key={op} value={op}>
            {t(`operators.${op}`)}
          </option>
        ))}
      </NativeSelect>
      {needsValue ? (
        <ConditionValue
          property={property}
          value={value}
          editable={editable}
          onChange={(next) => onChange({ ...condition, value: next })}
        />
      ) : null}
      {editable ? (
        <Button variant="ghost" size="icon-sm" onClick={onRemove}>
          <XIcon aria-hidden />
          <span className="sr-only">{t("removeFilter")}</span>
        </Button>
      ) : null}
    </li>
  );
}

function ConditionValue({
  property,
  value,
  editable,
  onChange,
}: {
  property: DatabaseProperty;
  value: FilterCondition["value"];
  editable: boolean;
  onChange: (value: FilterCondition["value"]) => void;
}) {
  const t = useTranslations("database");
  const label = t("filterValue");
  switch (property.type) {
    case "checkbox":
      return (
        <NativeSelect
          aria-label={label}
          value={value === false ? "false" : "true"}
          disabled={!editable}
          onChange={(e) => onChange(e.target.value === "true")}
          className="w-36"
        >
          <option value="true">{t("checked")}</option>
          <option value="false">{t("unchecked")}</option>
        </NativeSelect>
      );
    case "select":
      return (
        <NativeSelect
          aria-label={label}
          value={typeof value === "string" ? value : ""}
          disabled={!editable}
          onChange={(e) => onChange(e.target.value)}
          className="w-40"
        >
          {(property.config.options ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
      );
    case "date":
      return (
        <span className="flex items-center gap-1">
          <Input
            type="date"
            aria-label={label}
            value={typeof value === "string" && value !== "today" ? value : ""}
            disabled={!editable}
            onChange={(e) => onChange(e.target.value || "today")}
            className="h-9 w-40"
          />
          <Button
            size="sm"
            variant={value === "today" ? "secondary" : "ghost"}
            aria-pressed={value === "today"}
            disabled={!editable}
            onClick={() => onChange("today")}
          >
            {t("today")}
          </Button>
        </span>
      );
    case "number":
      return (
        <Input
          aria-label={label}
          inputMode="decimal"
          defaultValue={typeof value === "number" ? String(value) : ""}
          disabled={!editable}
          onBlur={(e) => {
            const n = Number(e.target.value.replace(",", "."));
            if (e.target.value.trim() !== "" && Number.isFinite(n) && n !== value) onChange(n);
          }}
          className="h-9 w-28"
        />
      );
    default:
      return (
        <Input
          aria-label={label}
          defaultValue={typeof value === "string" ? value : ""}
          disabled={!editable}
          maxLength={200}
          onBlur={(e) => {
            if (e.target.value !== value) onChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") onChange(e.currentTarget.value);
          }}
          className="h-9 w-40"
        />
      );
  }
}

function SortPopover({
  databaseId,
  view,
  properties,
  editable,
}: Omit<ToolbarProps, "search" | "onSearch">) {
  const t = useTranslations("database");
  const updateView = useUpdateView(databaseId);
  const sorts = (view.config.sorts ?? []).filter((s) =>
    properties.some((p) => p.id === s.property),
  );
  const setSorts = (next: typeof sorts) =>
    void updateView(view, { config: { ...view.config, sorts: next } });
  const unused = properties.filter((p) => !sorts.some((s) => s.property === p.id));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant={sorts.length > 0 ? "secondary" : "ghost"}>
          <ArrowUpDownIcon aria-hidden />
          {sorts.length > 0 ? t("sortCount", { count: sorts.length }) : t("sort")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(28rem,calc(100vw-2rem))]" aria-label={t("sortTitle")}>
        <div className="grid gap-3">
          <h3 className="text-sm font-medium">{t("sortTitle")}</h3>
          {sorts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noSorts")}</p>
          ) : (
            <ul className="grid gap-2">
              {sorts.map((sort, index) => (
                <li key={sort.property} className="flex flex-wrap items-center gap-2">
                  <NativeSelect
                    aria-label={t("filterProperty")}
                    value={sort.property}
                    disabled={!editable}
                    onChange={(e) =>
                      setSorts(
                        sorts.map((s, i) => (i === index ? { ...s, property: e.target.value } : s)),
                      )
                    }
                    className="w-44"
                  >
                    {properties
                      .filter((p) => p.id === sort.property || unused.includes(p))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </NativeSelect>
                  <NativeSelect
                    aria-label={t("sortDirection")}
                    value={sort.direction}
                    disabled={!editable}
                    onChange={(e) =>
                      setSorts(
                        sorts.map((s, i) =>
                          i === index ? { ...s, direction: e.target.value as "asc" | "desc" } : s,
                        ),
                      )
                    }
                    className="w-40"
                  >
                    <option value="asc">{t("ascending")}</option>
                    <option value="desc">{t("descending")}</option>
                  </NativeSelect>
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setSorts(sorts.filter((_, i) => i !== index))}
                    >
                      <XIcon aria-hidden />
                      <span className="sr-only">{t("removeSort")}</span>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {editable && sorts.length < 5 && unused[0] ? (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() =>
                setSorts([
                  ...sorts,
                  { property: (unused[0] as DatabaseProperty).id, direction: "asc" },
                ])
              }
            >
              <PlusIcon aria-hidden />
              {t("addSort")}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PropertiesPopover({
  databaseId,
  view,
  properties,
  editable,
}: Omit<ToolbarProps, "search" | "onSearch">) {
  const t = useTranslations("database");
  const updateView = useUpdateView(databaseId);
  const hidden = new Set(view.config.hidden_properties ?? []);
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void updateView(view, { config: { ...view.config, hidden_properties: [...next] } });
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost">
          <EyeIcon aria-hidden />
          {t("properties")}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={t("properties")}>
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("propertiesHint")}</p>
          <ul className="grid gap-0.5">
            {properties
              .filter((p) => p.type !== "title")
              .map((property) => {
                const isHidden = hidden.has(property.id);
                return (
                  <li key={property.id}>
                    <button
                      type="button"
                      disabled={!editable}
                      onClick={() => toggle(property.id)}
                      className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                    >
                      <PropertyIcon type={property.type} />
                      <span className="flex-1 truncate">{property.name}</span>
                      {isHidden ? (
                        <EyeOffIcon aria-hidden className="size-4 text-muted-foreground" />
                      ) : (
                        <EyeIcon aria-hidden className="size-4" />
                      )}
                      <span className="sr-only">
                        {isHidden
                          ? t("showProperty", { name: property.name })
                          : t("hideNamed", { name: property.name })}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchRows } from "@/features/databases/client";
import { SelectBadge } from "@/features/databases/components/select-badge";
import type { RowMutations } from "@/features/databases/hooks";
import {
  asDateValue,
  type DatabaseProperty,
  type DatabaseRow,
  type RelationTarget,
} from "@/features/databases/types";
import { PageIcon } from "@/features/pages/components/page-icon";
import { cn } from "@/lib/utils";

type EditorProps = {
  property: DatabaseProperty;
  row: DatabaseRow;
  mutations: RowMutations;
  /** Called when the edit is committed or cancelled (closes the popover). */
  onDone: () => void;
};

/** Editor for one value, shown inside a popover (table cell, board card, row page). */
export function ValueEditor(props: EditorProps) {
  switch (props.property.type) {
    case "title":
      return <TitleEditor {...props} />;
    case "text":
      return <TextEditor {...props} />;
    case "number":
      return <NumberEditor {...props} />;
    case "select":
      return <SelectEditor {...props} />;
    case "date":
      return <DateEditor {...props} />;
    case "relation":
      return <RelationEditor {...props} />;
    case "checkbox":
      return null;
  }
}

function TitleEditor({ row, mutations, onDone }: EditorProps) {
  const t = useTranslations("database");
  const [value, setValue] = useState(row.title);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value !== row.title) void mutations.rename(row.id, value);
    onDone();
  };
  return (
    <form onSubmit={submit} className="grid gap-2">
      <Input
        autoFocus
        aria-label={t("rowTitle")}
        value={value}
        maxLength={2000}
        onChange={(e) => setValue(e.target.value)}
      />
    </form>
  );
}

function TextEditor({ property, row, mutations, onDone }: EditorProps) {
  const t = useTranslations("database");
  const initial =
    typeof row.properties[property.id] === "string" ? row.properties[property.id] : "";
  const [value, setValue] = useState(initial as string);
  const save = () => {
    if (value !== initial)
      void mutations.setValue(row.id, property.id, value === "" ? null : value);
    onDone();
  };
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <textarea
        autoFocus
        aria-label={property.name}
        value={value}
        maxLength={20000}
        rows={4}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
        }}
        className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <Button type="submit" size="sm" className="justify-self-end">
        {t("save")}
      </Button>
    </form>
  );
}

function NumberEditor({ property, row, mutations, onDone }: EditorProps) {
  const raw = row.properties[property.id];
  const [value, setValue] = useState(typeof raw === "number" ? String(raw) : "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim().replace(",", ".");
    const next = trimmed === "" ? null : Number(trimmed);
    if (next === null || Number.isFinite(next)) {
      if (next !== (typeof raw === "number" ? raw : null))
        void mutations.setValue(row.id, property.id, next);
      onDone();
    }
  };
  return (
    <form onSubmit={submit}>
      <Input
        autoFocus
        inputMode="decimal"
        aria-label={property.name}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </form>
  );
}

function SelectEditor({ property, row, mutations, onDone }: EditorProps) {
  const t = useTranslations("database");
  const current = row.properties[property.id];
  const options = property.config.options ?? [];
  const choose = (id: string | null) => {
    if (id !== (current ?? null)) void mutations.setValue(row.id, property.id, id);
    onDone();
  };
  return (
    <div className="grid gap-1">
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noOptions")}</p>
      ) : (
        <ul className="grid gap-0.5" aria-label={property.name}>
          {options.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                aria-pressed={current === option.id}
                onClick={() => choose(option.id)}
                className="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <SelectBadge name={option.name} color={option.color} />
                {current === option.id ? <CheckIcon aria-hidden className="size-4" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {current ? (
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-start"
          onClick={() => choose(null)}
        >
          {t("clear")}
        </Button>
      ) : null}
    </div>
  );
}

function DateEditor({ property, row, mutations, onDone }: EditorProps) {
  const t = useTranslations("database");
  const id = useId();
  const initial = asDateValue(row.properties[property.id]);
  const [start, setStart] = useState(initial?.start.slice(0, 10) ?? "");
  const [end, setEnd] = useState(initial?.end?.slice(0, 10) ?? "");
  const [hasEnd, setHasEnd] = useState(Boolean(initial?.end));
  const invalid = hasEnd && end !== "" && start !== "" && end < start;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid) return;
    const next = start ? { start, end: hasEnd && end ? end : null } : null;
    void mutations.setValue(row.id, property.id, next);
    onDone();
  };
  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-1">
        <label htmlFor={`${id}-start`} className="text-xs font-medium text-muted-foreground">
          {t("startDate")}
        </label>
        <Input
          id={`${id}-start`}
          type="date"
          autoFocus
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </div>
      {hasEnd ? (
        <div className="grid gap-1">
          <label htmlFor={`${id}-end`} className="text-xs font-medium text-muted-foreground">
            {t("endDate")}
          </label>
          <Input
            id={`${id}-end`}
            type="date"
            value={end}
            min={start || undefined}
            aria-invalid={invalid || undefined}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setHasEnd(!hasEnd);
            if (hasEnd) setEnd("");
          }}
        >
          {hasEnd ? t("removeEndDate") : t("addEndDate")}
        </Button>
        <div className="flex gap-2">
          {initial ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void mutations.setValue(row.id, property.id, null);
                onDone();
              }}
            >
              {t("clear")}
            </Button>
          ) : null}
          <Button type="submit" size="sm" disabled={invalid}>
            {t("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}

function RelationEditor({ property, row, mutations }: EditorProps) {
  const t = useTranslations();
  const [search, setSearch] = useState("");
  const targetDb = property.config.target_database_id;
  const selected = row.relations[property.id] ?? [];
  const results = useQuery({
    queryKey: ["relation-search", targetDb, search],
    queryFn: () => searchRows(targetDb as string, search),
    enabled: Boolean(targetDb),
    staleTime: 10_000,
  });
  const update = (next: RelationTarget[]) => void mutations.setRelations(row.id, property.id, next);
  const untitled = t("common.untitled");

  if (!targetDb || results.isError)
    return <p className="text-sm text-muted-foreground">{t("database.relationMissing")}</p>;

  return (
    <div className="grid gap-2">
      {selected.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {selected.map((target) => {
            const title = target.title.trim() || untitled;
            return (
              <li
                key={target.id}
                className="inline-flex items-center gap-1 rounded bg-muted py-0.5 pr-0.5 pl-1.5 text-xs"
              >
                <PageIcon icon={target.icon} />
                <span className="max-w-40 truncate">{title}</span>
                <button
                  type="button"
                  onClick={() => update(selected.filter((s) => s.id !== target.id))}
                  className="inline-flex size-6 items-center justify-center rounded-sm hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <XIcon aria-hidden className="size-3.5" />
                  <span className="sr-only">{t("database.removeRelation", { title })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <Input
        autoFocus
        type="search"
        aria-label={t("database.relationSearch")}
        placeholder={t("database.relationSearch")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="grid max-h-56 gap-0.5 overflow-y-auto" aria-label={property.name}>
        {(results.data ?? []).map((target) => {
          const isSelected = selected.some((s) => s.id === target.id);
          return (
            <li key={target.id}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  update(
                    isSelected ? selected.filter((s) => s.id !== target.id) : [...selected, target],
                  )
                }
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                )}
              >
                <PageIcon icon={target.icon} />
                <span className="flex-1 truncate">{target.title.trim() || untitled}</span>
                {isSelected ? <CheckIcon aria-hidden className="size-4" /> : null}
              </button>
            </li>
          );
        })}
        {results.data?.length === 0 ? (
          <li className="px-2 py-1 text-sm text-muted-foreground">{t("database.relationEmpty")}</li>
        ) : null}
      </ul>
    </div>
  );
}

"use client";

import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUpdateView } from "@/features/databases/components/view-toolbar";
import {
  addMonths,
  localToday,
  monthGrid,
  moveDateValue,
  startOfMonth,
} from "@/features/databases/dates";
import { formatDay } from "@/features/databases/format";
import { type RowMutations, useRows } from "@/features/databases/hooks";
import {
  asDateValue,
  type DatabaseProperty,
  type DatabaseRow,
  type DatabaseView,
  type RowQuery,
} from "@/features/databases/types";
import { PageIcon } from "@/features/pages/components/page-icon";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

const MAX_PER_DAY = 3;

type Props = {
  databaseId: string;
  workspaceSlug: string;
  view: DatabaseView;
  properties: DatabaseProperty[];
  baseQuery: Omit<RowQuery, "limit" | "range">;
  mutations: RowMutations;
  editable: boolean;
  onAddProperty: () => void;
};

export function CalendarView({
  databaseId,
  workspaceSlug,
  view,
  properties,
  baseQuery,
  mutations,
  editable,
  onAddProperty,
}: Props) {
  const t = useTranslations("database");
  const locale = useLocale();
  const updateView = useUpdateView(databaseId);
  const today = localToday();
  const [month, setMonth] = useState(() => startOfMonth(today));
  const days = useMemo(() => monthGrid(month), [month]);
  const dates = properties.filter((p) => p.type === "date");
  const dateProperty = dates.find((p) => p.id === view.config.date_property) ?? dates[0];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
  );

  const { rows } = useRows(
    {
      ...baseQuery,
      limit: 1000,
      range: dateProperty
        ? { propertyId: dateProperty.id, from: days[0] as string, to: days[41] as string }
        : undefined,
    },
    Boolean(dateProperty),
  );

  if (!dateProperty) {
    return (
      <div className="grid justify-items-start gap-3 rounded-md border border-dashed p-6 text-sm">
        <p className="text-muted-foreground">{t("needDate")}</p>
        {editable ? (
          <Button size="sm" variant="outline" onClick={onAddProperty}>
            <PlusIcon aria-hidden />
            {t("addDateProperty")}
          </Button>
        ) : null}
      </div>
    );
  }

  const byDay = new Map<string, DatabaseRow[]>();
  for (const row of rows) {
    const value = asDateValue(row.properties[dateProperty.id]);
    if (!value) continue;
    const start = value.start.slice(0, 10);
    const end = value.end?.slice(0, 10) ?? start;
    for (const day of days) {
      if (day >= start && day <= end) byDay.set(day, [...(byDay.get(day) ?? []), row]);
    }
  }

  const onDragEnd = (event: DragEndEvent) => {
    const rowId = String(event.active.id).split("@")[0];
    const row = rows.find((r) => r.id === rowId);
    if (!row || !event.over) return;
    const day = String(event.over.id);
    const current = asDateValue(row.properties[dateProperty.id]);
    if (current?.start.slice(0, 10) === day) return;
    void mutations.setValue(row.id, dateProperty.id, moveDateValue(current, day));
  };

  const weekdays = days.slice(0, 7).map((day) => ({
    short: formatDay(day, locale, {
      weekday: "short",
      day: undefined,
      month: undefined,
      year: undefined,
    }),
    long: formatDay(day, locale, {
      weekday: "long",
      day: undefined,
      month: undefined,
      year: undefined,
    }),
  }));
  const formatted = formatDay(month, locale, { month: "long", year: "numeric", day: undefined });
  // Sentence case ("diciembre de 2026" → "Diciembre de 2026").
  const monthLabel = formatted.charAt(0).toLocaleUpperCase(locale) + formatted.slice(1);
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-40 text-base font-semibold" aria-live="polite">
          {monthLabel}
        </h3>
        <Button variant="outline" size="icon-sm" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeftIcon aria-hidden />
          <span className="sr-only">{t("previousMonth")}</span>
        </Button>
        <Button variant="outline" size="sm" onClick={() => setMonth(startOfMonth(today))}>
          {t("today")}
        </Button>
        <Button variant="outline" size="icon-sm" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRightIcon aria-hidden />
          <span className="sr-only">{t("nextMonth")}</span>
        </Button>
        {dates.length > 1 ? (
          <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
            {t("dateProperty")}
            <NativeSelect
              value={dateProperty.id}
              disabled={!editable}
              onChange={(e) =>
                void updateView(view, {
                  config: { ...view.config, date_property: e.target.value },
                })
              }
              className="w-44"
            >
              {dates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
      </div>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[42rem] table-fixed border-collapse text-sm">
            <caption className="sr-only">{monthLabel}</caption>
            <thead>
              <tr>
                {weekdays.map((weekday) => (
                  <th
                    key={weekday.long}
                    scope="col"
                    className="border-b px-2 py-1.5 text-left text-xs font-medium text-muted-foreground capitalize"
                  >
                    <abbr title={weekday.long} className="no-underline">
                      {weekday.short}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0]}>
                  {week.map((day) => (
                    <DayCell
                      key={day}
                      day={day}
                      inMonth={day.slice(0, 7) === month.slice(0, 7)}
                      isToday={day === today}
                      rows={byDay.get(day) ?? []}
                      dateProperty={dateProperty}
                      workspaceSlug={workspaceSlug}
                      mutations={mutations}
                      editable={editable}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DndContext>
    </div>
  );
}

function DayCell({
  day,
  inMonth,
  isToday,
  rows,
  dateProperty,
  workspaceSlug,
  mutations,
  editable,
}: {
  day: string;
  inMonth: boolean;
  isToday: boolean;
  rows: DatabaseRow[];
  dateProperty: DatabaseProperty;
  workspaceSlug: string;
  mutations: RowMutations;
  editable: boolean;
}) {
  const t = useTranslations("database");
  const locale = useLocale();
  const { setNodeRef, isOver } = useDroppable({ id: day, disabled: !editable });
  const label = formatDay(day, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const visible = rows.slice(0, MAX_PER_DAY);
  const hidden = rows.length - visible.length;

  return (
    <td
      ref={setNodeRef}
      className={cn(
        "group/day h-28 border-r border-b p-1 align-top last:border-r-0",
        !inMonth && "bg-muted/30",
        isOver && "bg-primary/10",
      )}
    >
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-full text-xs",
            !inMonth && "text-muted-foreground",
            isToday && "bg-primary font-semibold text-primary-foreground",
          )}
        >
          <span aria-hidden>{Number(day.slice(8, 10))}</span>
          <span className="sr-only">{label}</span>
        </span>
        {editable ? (
          <button
            type="button"
            onClick={() => void mutations.create({ [dateProperty.id]: { start: day, end: null } })}
            className="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover/day:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:opacity-100"
          >
            <PlusIcon aria-hidden className="size-3.5" />
            <span className="sr-only">{t("newRowOn", { date: label })}</span>
          </button>
        ) : null}
      </div>
      <ul className="mt-1 grid gap-0.5">
        {visible.map((row) => (
          <CalendarChip
            key={row.id}
            dragId={`${row.id}@${day}`}
            row={row}
            workspaceSlug={workspaceSlug}
            editable={editable}
          />
        ))}
      </ul>
      {hidden > 0 ? (
        <Popover>
          <PopoverTrigger className="mt-0.5 rounded-sm px-1 text-xs text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {t("moreInDay", { count: hidden })}
            <span className="sr-only">: {t("moreInDayLabel", { date: label })}</span>
          </PopoverTrigger>
          <PopoverContent aria-label={label} className="w-64">
            <p className="mb-2 text-sm font-medium">{label}</p>
            <ul className="grid gap-0.5">
              {rows.map((row) => (
                <CalendarChip
                  key={row.id}
                  dragId={`${row.id}@more@${day}`}
                  row={row}
                  workspaceSlug={workspaceSlug}
                  editable={false}
                />
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </td>
  );
}

function CalendarChip({
  dragId,
  row,
  workspaceSlug,
  editable,
}: {
  /** Unique per occurrence: a multi-day row appears on several days. */
  dragId: string;
  row: DatabaseRow;
  workspaceSlug: string;
  editable: boolean;
}) {
  const t = useTranslations("common");
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: dragId, disabled: !editable });
  return (
    <li ref={setNodeRef} {...listeners} className={cn(isDragging && "opacity-40")}>
      <Link
        href={routes.page(workspaceSlug, row.id)}
        className="flex min-w-0 items-center gap-1 rounded-sm bg-primary/10 px-1.5 py-0.5 text-xs hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <PageIcon icon={row.icon} className="size-3.5 text-xs" />
        <span className="truncate">{row.title.trim() || t("untitled")}</span>
      </Link>
    </li>
  );
}

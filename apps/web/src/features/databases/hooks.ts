"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import {
  createRowAction,
  moveRowAction,
  setRowPropertyAction,
  setRowRelationsAction,
} from "@/features/databases/actions";
import { fetchRow, fetchRows, fetchSchema } from "@/features/databases/client";
import {
  databaseKeys,
  type DatabaseRow,
  type DatabaseSchema,
  type RelationTarget,
  type RowQuery,
  type RowsPage,
} from "@/features/databases/types";
import { archivePageAction, renamePageAction } from "@/features/pages/actions";
import type { ActionResult } from "@/lib/action-state";
import { getBrowserClient } from "@/lib/supabase/browser";

export function useDatabaseSchema(databaseId: string, initialData?: DatabaseSchema) {
  return useQuery({
    queryKey: databaseKeys.schema(databaseId),
    queryFn: () => fetchSchema(databaseId),
    initialData,
    staleTime: 30_000,
  });
}

export function useRows(query: RowQuery, enabled = true) {
  const result = useInfiniteQuery({
    queryKey: databaseKeys.rowQuery(query),
    queryFn: ({ pageParam }) => fetchRows(query, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    staleTime: 10_000,
    placeholderData: (previous) => previous,
    enabled,
  });
  const rows = useMemo(() => result.data?.pages.flatMap((p) => p.rows) ?? [], [result.data]);
  const total = result.data?.pages[0]?.total ?? 0;
  return { ...result, rows, total };
}

export function useRow(databaseId: string, rowId: string) {
  return useQuery({
    queryKey: databaseKeys.row(databaseId, rowId),
    queryFn: () => fetchRow(rowId),
    staleTime: 10_000,
  });
}

/**
 * Listens to `db:<id>` (row_changed, schema_changed: ids only) and refetches with RLS.
 * Our own changes also arrive here, which keeps every open view in sync.
 */
export function useDatabaseRealtime(databaseId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const supabase = getBrowserClient();
    let cancelled = false;
    let channel: RealtimeChannel | undefined;
    const timers: Partial<Record<"rows" | "schema", ReturnType<typeof setTimeout>>> = {};
    const schedule = (kind: "rows" | "schema") => {
      clearTimeout(timers[kind]);
      timers[kind] = setTimeout(() => {
        void queryClient.invalidateQueries({
          queryKey:
            kind === "rows" ? databaseKeys.rows(databaseId) : databaseKeys.schema(databaseId),
        });
        // A schema change (deleted option, converted type) also changes the values.
        if (kind === "schema")
          void queryClient.invalidateQueries({ queryKey: databaseKeys.rows(databaseId) });
      }, 300);
    };
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`db:${databaseId}`, { config: { private: true } })
        .on("broadcast", { event: "row_changed" }, () => schedule("rows"))
        .on("broadcast", { event: "schema_changed" }, () => schedule("schema"))
        .subscribe();
    })();
    return () => {
      cancelled = true;
      clearTimeout(timers.rows);
      clearTimeout(timers.schema);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [databaseId, queryClient]);
}

type RowsData = InfiniteData<RowsPage, number>;

/** Row mutations with optimistic updates of every cached query of the database. */
export function useRowMutations(databaseId: string) {
  const queryClient = useQueryClient();
  const message = useMessage();
  const rowsKey = databaseKeys.rows(databaseId);

  const patchRows = useCallback(
    (update: (row: DatabaseRow) => DatabaseRow | null) => {
      queryClient.setQueriesData<RowsData | DatabaseRow>({ queryKey: rowsKey }, (data) => {
        if (!data) return data;
        // A single row (row page) or the pages of a list query.
        if (!("pages" in data)) return update(data) ?? data;
        return {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            rows: page.rows.flatMap((row) => {
              const next = update(row);
              return next ? [next] : [];
            }),
          })),
        };
      });
    },
    [queryClient, rowsKey],
  );

  const run = useCallback(
    async (optimistic: () => void, action: () => Promise<ActionResult<unknown>>) => {
      await queryClient.cancelQueries({ queryKey: rowsKey });
      const snapshot = queryClient.getQueriesData<RowsData | DatabaseRow>({ queryKey: rowsKey });
      optimistic();
      const result = await action();
      if (!result.ok) {
        for (const [key, data] of snapshot) queryClient.setQueryData(key, data);
        toast.error(message(result.error));
      }
      void queryClient.invalidateQueries({ queryKey: rowsKey });
      return result;
    },
    [message, queryClient, rowsKey],
  );

  return useMemo(
    () => ({
      setValue: (rowId: string, propertyId: string, value: unknown) =>
        run(
          () =>
            patchRows((row) => {
              if (row.id !== rowId) return row;
              const properties = { ...row.properties };
              if (value === null) delete properties[propertyId];
              else properties[propertyId] = value;
              return { ...row, properties };
            }),
          () => setRowPropertyAction({ rowId, propertyId, value }),
        ),
      setRelations: (rowId: string, propertyId: string, targets: RelationTarget[]) =>
        run(
          () =>
            patchRows((row) =>
              row.id === rowId
                ? { ...row, relations: { ...row.relations, [propertyId]: targets } }
                : row,
            ),
          () => setRowRelationsAction({ rowId, propertyId, targetIds: targets.map((t) => t.id) }),
        ),
      rename: (rowId: string, title: string) =>
        run(
          () => patchRows((row) => (row.id === rowId ? { ...row, title } : row)),
          () => renamePageAction({ pageId: rowId, title }),
        ),
      archive: (rowId: string) =>
        run(
          () => patchRows((row) => (row.id === rowId ? null : row)),
          () => archivePageAction({ pageId: rowId }),
        ),
      move: (
        rowId: string,
        beforeId: string | null,
        afterId: string | null,
        change?: { propertyId: string; value: unknown },
      ) =>
        run(
          () =>
            change
              ? patchRows((row) => {
                  if (row.id !== rowId) return row;
                  const properties = { ...row.properties };
                  if (change.value === null) delete properties[change.propertyId];
                  else properties[change.propertyId] = change.value;
                  return { ...row, properties };
                })
              : undefined,
          () => moveRowAction({ rowId, beforeId, afterId, change }),
        ),
      create: async (properties: Record<string, unknown> = {}, title = "") => {
        const result = await createRowAction({ databaseId, title, properties });
        if (!result.ok) toast.error(message(result.error));
        void queryClient.invalidateQueries({ queryKey: rowsKey });
        return result;
      },
    }),
    [databaseId, message, patchRows, queryClient, rowsKey, run],
  );
}

export type RowMutations = ReturnType<typeof useRowMutations>;

/** Schema mutations: run the action, report errors and refetch the schema and rows. */
export function useSchemaAction(databaseId: string) {
  const queryClient = useQueryClient();
  const message = useMessage();
  return useCallback(
    async <T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
      const result = await action();
      if (!result.ok) toast.error(message(result.error));
      await queryClient.invalidateQueries({ queryKey: databaseKeys.schema(databaseId) });
      void queryClient.invalidateQueries({ queryKey: databaseKeys.rows(databaseId) });
      return result;
    },
    [databaseId, message, queryClient],
  );
}

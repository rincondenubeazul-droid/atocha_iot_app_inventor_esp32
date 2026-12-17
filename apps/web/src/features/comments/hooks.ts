"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { type CommentThread, threadsSchema } from "@/features/comments/schemas";
import { getBrowserClient } from "@/lib/supabase/browser";

export const commentKeys = { page: (pageId: string) => ["comments", pageId] as const };

/** Comment threads of a page, read with the user's session (RLS). */
export function useComments(pageId: string, enabled: boolean) {
  return useQuery({
    queryKey: commentKeys.page(pageId),
    enabled,
    queryFn: async (): Promise<CommentThread[]> => {
      const { data, error } = await getBrowserClient().rpc("list_page_comments", {
        p_page_id: pageId,
      });
      if (error) throw new Error(error.code ?? "comments");
      return threadsSchema.parse(data ?? []);
    },
  });
}

/** Refetches the comments when the page's private channel says they changed. */
export function useCommentsRealtime(pageId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const supabase = getBrowserClient();
    let cancelled = false;
    let channel: RealtimeChannel | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`page:${pageId}`, { config: { private: true } })
        .on("broadcast", { event: "comments_changed" }, () => {
          clearTimeout(timer);
          timer = setTimeout(
            () => void queryClient.invalidateQueries({ queryKey: commentKeys.page(pageId) }),
            300,
          );
        })
        .subscribe();
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, pageId, queryClient]);
}

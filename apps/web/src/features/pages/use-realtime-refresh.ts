"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";

/**
 * Subscribes to private Broadcast topics and refreshes the server components when
 * a change arrives. Payloads only carry ids; the data is fetched again with RLS.
 */
export function useRealtimeRefresh(topics: string[], event = "page_changed") {
  const router = useRouter();
  const key = topics.join("|");

  useEffect(() => {
    const supabase = getBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const channels: RealtimeChannel[] = [];
    const scheduleRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      for (const topic of key.split("|")) {
        channels.push(
          supabase
            .channel(topic, { config: { private: true } })
            .on("broadcast", { event }, scheduleRefresh)
            .subscribe(),
        );
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      for (const channel of channels) void supabase.removeChannel(channel);
    };
  }, [key, event, router]);
}

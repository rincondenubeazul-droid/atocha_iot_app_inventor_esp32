import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@repo/db";
import { env } from "@/lib/env";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Browser client (singleton). Used for Realtime; data mutations go through Server Actions. */
export function getBrowserClient() {
  client ??= createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  return client;
}

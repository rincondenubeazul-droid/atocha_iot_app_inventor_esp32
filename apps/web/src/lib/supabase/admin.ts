import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@repo/db";
import { env } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";

let client: ReturnType<typeof createClient<Database>> | undefined;

/**
 * Supabase client with the secret key: bypasses RLS. Only for work the server
 * does after checking permissions itself (e.g. signing Storage URLs for a file
 * the user can see through RLS). Never pass user input to it unchecked.
 */
export function createAdminClient() {
  if (!serverEnv.SUPABASE_SECRET_KEY) {
    throw new Error("SUPABASE_SECRET_KEY is not configured");
  }
  client ??= createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, serverEnv.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

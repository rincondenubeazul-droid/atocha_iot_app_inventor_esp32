import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@repo/db";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** Supabase client bound to the current request's session (RLS applies). */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component: the proxy already refreshes the session.
          }
        },
      },
    },
  );
}

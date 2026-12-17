import { createClient } from "@supabase/supabase-js";
import type { Database } from "@repo/db";
import type { PageAccess, PageStore } from "./store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Supabase with the secret key (bypasses RLS): every call is made on behalf of a
 * user whose token was verified, and access is checked with `collab_page_access`.
 */
export function createSupabaseStore(url: string, secretKey: string): PageStore {
  const client = createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  return {
    async verifyToken(token) {
      if (!token || token.length > 8192) return null;
      const { data, error } = await client.auth.getClaims(token);
      if (error || !data) return null;
      const { sub, exp, role } = data.claims;
      if (role !== "authenticated" || typeof sub !== "string" || !UUID.test(sub)) return null;
      return { userId: sub, expiresAt: typeof exp === "number" ? exp * 1000 : 0 };
    },

    async pageAccess(userId, pageId) {
      const { data, error } = await client.rpc("collab_page_access", {
        p_user_id: userId,
        p_page_id: pageId,
      });
      if (error) throw new Error(`collab_page_access failed: ${error.message}`);
      return (data as PageAccess | null) ?? null;
    },

    async load(pageId) {
      const { data, error } = await client.rpc("collab_load_document", { p_page_id: pageId });
      if (error) throw new Error(`collab_load_document failed: ${error.message}`);
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      const { ydoc, blocks } = data as { ydoc: string | null; blocks: unknown };
      return {
        state: typeof ydoc === "string" ? new Uint8Array(Buffer.from(ydoc, "base64")) : null,
        blocks,
      };
    },

    async save(pageId, { state, blocks, plainText, userId }) {
      const { error } = await client.rpc("collab_store_document", {
        p_page_id: pageId,
        p_ydoc: Buffer.from(state).toString("base64"),
        p_blocks: blocks,
        p_plain_text: plainText,
        // The column is nullable; the generated type is not.
        p_user_id: userId as string,
      });
      if (error) throw new Error(`collab_store_document failed: ${error.message}`);
    },
  };
}

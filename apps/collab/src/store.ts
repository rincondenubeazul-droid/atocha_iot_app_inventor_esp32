import type { StoredBlock } from "@repo/editor-schema";

export type PageAccess = "view" | "comment" | "edit" | "full_access";

export type VerifiedUser = { userId: string; expiresAt: number };

export type StoredDocument = { state: Uint8Array | null; blocks: unknown };

export type SaveInput = {
  state: Uint8Array;
  blocks: StoredBlock[];
  plainText: string;
  userId: string | null;
};

/** Everything the server needs from the outside world (Supabase in production, fakes in tests). */
export interface PageStore {
  /** Verifies a Supabase access token; null when it is invalid or expired. */
  verifyToken(token: string): Promise<VerifiedUser | null>;
  /** Access of a user to a page; null when none or the page is archived. */
  pageAccess(userId: string, pageId: string): Promise<PageAccess | null>;
  /** Saved state of a page; null when the page does not exist. */
  load(pageId: string): Promise<StoredDocument | null>;
  save(pageId: string, input: SaveInput): Promise<void>;
}

export function canEdit(access: PageAccess | null): boolean {
  return access === "edit" || access === "full_access";
}

import type { Enums } from "@repo/db";

export type PageAccess = Enums<"page_access">;

const ACCESS_ORDER: Record<PageAccess, number> = { view: 0, comment: 1, edit: 2, full_access: 3 };

/** True when `access` is at least `required` (null means no access). */
export function hasAccess(access: PageAccess | null, required: PageAccess): boolean {
  return access !== null && ACCESS_ORDER[access] >= ACCESS_ORDER[required];
}

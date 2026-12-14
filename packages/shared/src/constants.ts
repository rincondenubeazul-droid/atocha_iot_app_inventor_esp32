/** Versions of the legal documents users accept. Bump when the texts change. */
export const LEGAL_VERSIONS = {
  terms: "2026-12",
  privacy: "2026-12",
} as const;

export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Roles that can be granted by invitation or role change (ownership is transferred). */
export const ASSIGNABLE_ROLES = ["admin", "member"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const PAGE_TITLE_MAX = 2000;
export const WORKSPACE_NAME_MAX = 100;
export const DISPLAY_NAME_MAX = 100;
export const PASSWORD_MIN = 10;
/** Days a page stays in the trash before it is purged. */
export const TRASH_RETENTION_DAYS = 30;
